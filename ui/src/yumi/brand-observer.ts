// YUMI AI display filter for the dashboard page (loaded right after start-up, outside the start-up bundle).
// Everything visible (texts, tooltips, placeholders) is shown through yumiBrandText; links to the upstream
// websites are hidden. Text already on screen when this loads is swept once.
import { BUILD_LINE_RE, CLIENT_LABELS, yumiBrandText } from "./brand.ts";

const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "TEXTAREA", "INPUT", "CODE-EDITOR"]);
const ATTRS = ["title", "placeholder", "aria-label", "alt", "aria-description"];

function editable(node: Node | null): boolean {
  for (let n: Node | null = node; n; n = n.parentNode) {
    if (n instanceof HTMLElement) {
      if (SKIP_TAGS.has(n.tagName) || n.isContentEditable) {
        return true;
      }
    }
  }
  return false;
}


function fixText(node: Text): void {
  const v = node.data;
  const build = BUILD_LINE_RE.exec(v);
  if (build) {
    node.data = `${build[1]}YUMI AI · engine ${build[2]}${build[3]}`;
    return;
  }
  if (v.indexOf("penClaw") === -1 && v.indexOf("openclaw") === -1) {
    return;
  }
  const label = CLIENT_LABELS[v.trim()];
  if (label) {
    node.data = v.replace(v.trim(), label);
    return;
  }
  if (editable(node.parentNode)) {
    return;
  }
  const next = yumiBrandText(v);
  if (next !== v) {
    node.data = next;
  }
}

const OUTSIDE_LINK_RE = /^https?:\/\/(?:[a-z0-9-]+\.)*(?:openclaw\.ai|github\.com\/openclaw)(?:[/?#]|$)/i;

function fixAttrs(el: Element): void {
  if (el.tagName === "A") {
    const href = el.getAttribute("href");
    if (href && OUTSIDE_LINK_RE.test(href)) {
      (el as HTMLElement).hidden = true;
    }
  }
  for (const name of ATTRS) {
    const v = el.getAttribute(name);
    if (v && (v.indexOf("OpenClaw") !== -1 || v.indexOf("openclaw") !== -1)) {
      const next = yumiBrandText(v);
      if (next !== v) {
        el.setAttribute(name, next);
      }
    }
  }
}

function sweep(root: Node): void {
  if (root.nodeType === Node.TEXT_NODE) {
    fixText(root as Text);
    return;
  }
  if (root instanceof Element) {
    fixAttrs(root);
    if (SKIP_TAGS.has(root.tagName)) {
      return;
    }
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) {
      fixText(n as Text);
    } else {
      fixAttrs(n as Element);
      const sr = (n as Element).shadowRoot;
      if (sr) {
        observe(sr);
      }
    }
  }
}

const observed = new WeakSet<Node>();
const observer =
  typeof MutationObserver === "function"
    ? new MutationObserver((records) => {
        for (const r of records) {
          if (r.type === "characterData") {
            fixText(r.target as Text);
          } else if (r.type === "attributes") {
            fixAttrs(r.target as Element);
          } else {
            r.addedNodes.forEach((n) => sweep(n));
          }
        }
      })
    : null;

function observe(root: Node): void {
  if (!observer || observed.has(root)) {
    return;
  }
  observed.add(root);
  observer.observe(root, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: [...ATTRS, "href"],
  });
  sweep(root);
}

/** Start the display filter (call once, as early as possible). */
export function installYumiBrandObserver(): void {
  if (typeof document === "undefined") {
    return;
  }
  const original = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (this: Element, init: ShadowRootInit): ShadowRoot {
    const root = original.call(this, init);
    queueMicrotask(() => observe(root));
    return root;
  };
  observe(document.documentElement);
  const titleFix = () => {
    const next = yumiBrandText(document.title);
    if (next !== document.title) {
      document.title = next;
    }
  };
  titleFix();
  const head = document.querySelector("title");
  if (head && observer) {
    new MutationObserver(titleFix).observe(head, { childList: true, characterData: true, subtree: true });
  }
}
