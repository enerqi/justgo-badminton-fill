/**
 * Network guard. While a fill runs it sees every write the page can make: XMLHttpRequest (jQuery uses it), fetch,
 * navigator.sendBeacon and form submission. The site talks to its server through one RPC endpoint whose request body
 * names the commands to run; only player search, fixture reload, and the save that follows the filler's own DONE/OK
 * click (of the chosen fixture, keeping it Pending) get through. Any other write to JustGo is blocked and stops the
 * run; a write to another site (analytics) is dropped quietly. The rule itself is `judgeRequest` in domain.ts; this
 * file only intercepts, and reports every save, block and drop for the audit log. It also records search answers
 * and reloads, which is how the filler knows a search or a save has finished. Installed only while the filler works.
 */

import {
  type AuditEntry,
  BLOCK_REASONS,
  commands,
  type GuardRules,
  isEndpoint,
  isReload,
  isSave,
  judgeRequest,
  type Member,
  membersIn,
  searchQuery,
} from "./domain";

const REQUEST_KEY = Symbol("justgo-badminton-fill-request");
type TaggedXhr = XMLHttpRequest & { [REQUEST_KEY]?: { method: string; url: string } };

export interface GuardEvents {
  /** A blocked write: the filler stops. */
  readonly onBlock: (message: string) => void;
  /** Every save, block and drop, for the audit log. */
  readonly onAudit: (entry: AuditEntry) => void;
}

/** A body as text for the rules and the log; a non-text body (FormData, Blob) is never a readable command. */
const bodyText = (body: unknown): string =>
  typeof body === "string" ? body : body == null ? "" : `[${Object.prototype.toString.call(body)}]`;

export class NetGuard {
  blocked: string[] = [];
  /** search text -> the members in each answer to it (the page often sends the same search twice) */
  searches = new Map<string, Member[][]>();
  reloads = 0;
  private restore: (() => void) | null = null;

  constructor(private readonly events: GuardEvents) {}

  get active(): boolean {
    return this.restore !== null;
  }

  /** `rules` is read on every request: whether a save is expected changes while the filler works. */
  install(rules: () => GuardRules): void {
    if (this.restore) throw new Error("guard already installed");
    this.blocked = [];
    const proto = XMLHttpRequest.prototype;
    const { open, send } = proto;
    const origFetch = window.fetch;
    const origBeacon = navigator.sendBeacon;
    const formProto = HTMLFormElement.prototype;
    const { submit, requestSubmit } = formProto;
    const guard = this;

    proto.open = function (this: TaggedXhr, ...args: unknown[]) {
      this[REQUEST_KEY] = { method: String(args[0]), url: String(args[1]) };
      return (open as (...a: unknown[]) => void).apply(this, args);
    };
    proto.send = function (this: TaggedXhr, body?: Document | XMLHttpRequestBodyInit | null) {
      const { method, url } = this[REQUEST_KEY] ?? { method: "GET", url: "" };
      const text = bodyText(body);
      if (!guard.permit(method, url, text, rules())) {
        // Never reaches the server. Fail the request the way a network error would, so jQuery's error path runs.
        setTimeout(() => {
          this.dispatchEvent(new ProgressEvent("error"));
          this.dispatchEvent(new ProgressEvent("loadend"));
        });
        return;
      }
      if (isEndpoint(url)) guard.watch(this, text);
      return send.call(this, body);
    };
    window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      // A Request object's own body can't be read synchronously: it counts as unreadable, so it is refused.
      const text =
        input instanceof Request && init?.body === undefined && method !== "GET" ? "[Request]" : bodyText(init?.body);
      if (!guard.permit(method, url, text, rules())) {
        return Promise.reject(new TypeError("blocked by justgo-badminton-fill"));
      }
      return origFetch.call(window, input, init);
    }) as typeof fetch; // Bun's types add fetch.preconnect, which browsers do not have
    navigator.sendBeacon = (url: string | URL, data?: BodyInit | null) =>
      guard.permit("POST", String(url), bodyText(data), rules()) && origBeacon.call(navigator, url, data);
    const onSubmit = (e: SubmitEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      guard.refuseForm(e.target);
    };
    window.addEventListener("submit", onSubmit, true);
    formProto.submit = function (this: HTMLFormElement) {
      guard.refuseForm(this);
    };
    formProto.requestSubmit = function (this: HTMLFormElement) {
      guard.refuseForm(this);
    };
    this.restore = () => {
      proto.open = open;
      proto.send = send;
      window.fetch = origFetch;
      navigator.sendBeacon = origBeacon;
      window.removeEventListener("submit", onSubmit, true);
      formProto.submit = submit;
      formProto.requestSubmit = requestSubmit;
    };
  }

  uninstall(): void {
    this.restore?.();
    this.restore = null;
  }

  private permit(method: string, url: string, body: string, rules: GuardRules): boolean {
    const verdict = judgeRequest(method, url, body, rules);
    const entry = { time: new Date().toISOString(), method, url, body };
    switch (verdict.kind) {
      case "allow":
        if (isSave(body)) this.events.onAudit({ ...entry, what: "saved", reason: null });
        return true;
      case "block": {
        const reason = BLOCK_REASONS[verdict.reason];
        this.blocked.push(`${reason}: ${method} ${url}`);
        this.events.onAudit({ ...entry, what: "blocked", reason });
        this.events.onBlock(`${reason}: ${method} ${url} ${body.slice(0, 200)}`);
        return false;
      }
      case "drop":
        this.events.onAudit({ ...entry, what: "dropped", reason: null });
        return false;
      default: {
        const never: never = verdict;
        throw new Error(`unhandled verdict ${JSON.stringify(never)}`);
      }
    }
  }

  private refuseForm(target: EventTarget | null): void {
    const url = target instanceof HTMLFormElement ? target.action : "";
    const reason = BLOCK_REASONS.formSubmit;
    this.blocked.push(`${reason}: ${url}`);
    this.events.onAudit({ time: new Date().toISOString(), method: "POST", url, body: "", what: "blocked", reason });
    this.events.onBlock(`${reason}: ${url}`);
  }

  private watch(xhr: XMLHttpRequest, body: string): void {
    for (const c of commands(body) ?? []) {
      const query = searchQuery(c);
      if (query !== null) {
        xhr.addEventListener("load", () => {
          const list = this.searches.get(query) ?? [];
          list.push(membersIn(xhr.responseText));
          this.searches.set(query, list);
        });
      } else if (isReload(c)) {
        xhr.addEventListener("load", () => {
          this.reloads += 1;
        });
      }
    }
  }
}
