import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

/** Minimal DOM stub so toast.ts can be tested directly in Node without a browser. */
function installDomStub() {
  const elementsById = new Map<string, StubEl>();
  class StubClassList {
    private set = new Set<string>();
    add(...cls: string[]) { cls.forEach((c) => this.set.add(c)); }
    remove(...cls: string[]) { cls.forEach((c) => this.set.delete(c)); }
    contains(c: string) { return this.set.has(c); }
    get list() { return [...this.set]; }
    setFromString(s: string) {
      this.set = new Set(s.split(/\s+/).filter(Boolean));
    }
  }
  class StubEl {
    id = '';
    tag: string;
    private _className = '';
    classList = new StubClassList();
    textContent = '';
    children: StubEl[] = [];
    dataset: Record<string, string> = {};
    style: Record<string, string> = {};
    parent: StubEl | null = null;
    constructor(tag: string) { this.tag = tag; }
    set className(v: string) {
      this._className = v;
      this.classList.setFromString(v);
    }
    get className() { return this._className; }
    set innerHTML(v: string) {
      if (v === '') this.children = [];
    }
    appendChild(child: StubEl) {
      child.parent = this;
      this.children.push(child);
      if (child.id) elementsById.set(child.id, child);
      return child;
    }
    remove() {
      if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this);
      this.parent = null;
    }
    querySelectorAll(sel: string) {
      if (sel === '.line:not(.out)') {
        return this.children.filter((c) => c.classList.contains('line') && !c.classList.contains('out'));
      }
      return [];
    }
  }
  const head = new StubEl('head');
  const body = new StubEl('body');
  (globalThis as unknown as Record<string, unknown>).document = {
    head,
    body,
    createElement: (tag: string) => new StubEl(tag),
    getElementById: (id: string) => elementsById.get(id) ?? null,
  };
  return {
    lines: () => (elementsById.get('ho-top-col')?.children ?? []).filter((c) => !c.classList.contains('out')),
  };
}

const dom = installDomStub();
const { toast, lineRoom, resetToasts, parseEarningPesewas } = await import('../src/ui/toast.ts');
const { setUiActivityState, getUiActivity, resetUiState } = await import('../src/ui/uiState.ts');

beforeEach(() => {
  resetUiState();
  resetToasts();
});

afterEach(() => {
  resetUiState();
  resetToasts();
});

test('walking: routine and mission notifications show and deduplicate', () => {
  assert.equal(getUiActivity(), 'walking');
  toast('Kofi waved at you', 'friend');
  toast('Kofi waved at you', 'friend'); // duplicate ignored
  toast('📚 CSC 101 at LT1', 'class');
  const texts = dom.lines().map((l) => l.textContent);
  assert.deepEqual(texts, ['Kofi waved at you', '📚 CSC 101 at LT1']);
});

test('driving: defers routine friend chatter while keeping money and mission updates', () => {
  setUiActivityState({ driving: true });
  assert.equal(getUiActivity(), 'driving');
  toast('Kofi: "How far?"', 'friend');
  toast('Ama: "Akpe!" GH₵ 5.00', 'money');
  toast('📚 CSC 101 started', 'class');
  assert.deepEqual(
    dom.lines().map((l) => l.textContent),
    ['Ama: "Akpe!" GH₵ 5.00', '📚 CSC 101 started'],
  );

  // Stopping driving flushes the deferred friend notice.
  setUiActivityState({ driving: false });
  assert.equal(getUiActivity(), 'walking');
  assert.ok(dom.lines().some((l) => l.textContent === 'Kofi: "How far?"'));
});

test('talking / phone open: defers routine toasts and resumes when interaction ends', () => {
  setUiActivityState({ talking: true });
  assert.equal(getUiActivity(), 'talking');
  toast('Kofi: "Nice shoes"', 'friend');
  toast('Ama: "Akpe!" GH₵ 4.00', 'money');
  assert.equal(dom.lines().length, 0);

  setUiActivityState({ talking: false });
  assert.equal(dom.lines().length, 2);

  resetToasts();
  setUiActivityState({ phone: true });
  assert.equal(getUiActivity(), 'phone');
  toast('Routine notice');
  assert.equal(dom.lines().length, 0);
  setUiActivityState({ phone: false });
  assert.deepEqual(dom.lines().map((l) => l.textContent), ['Routine notice']);
});

test('critical alerts bypass deferral and preempt routine lines when capacity is full', () => {
  lineRoom(1, false);
  toast('Routine line', 'friend');
  assert.deepEqual(dom.lines().map((l) => l.textContent), ['Routine line']);

  setUiActivityState({ talking: true });
  toast('💥 Crash! Vehicle damaged.', undefined, { priority: 1 });
  assert.deepEqual(dom.lines().map((l) => l.textContent), ['💥 Crash! Vehicle damaged.']);
});

test('money-toast coalescing combines repeated positive earnings and preserves non-earning notices', () => {
  assert.equal(parseEarningPesewas('Bought water for GH₵ 2.00.'), null);
  assert.equal(parseEarningPesewas('Ama: "Akpe!" GH₵ 10.00'), 1000);

  toast('Ama: "Akpe!" GH₵ 10.00', 'money');
  toast('Kofi: "Akpe!" GH₵ 15.00', 'money');
  assert.deepEqual(dom.lines().map((l) => l.textContent), ['💰 Earned +GH₵ 25.00']);

  // A spending notice is not merged into earnings.
  toast('Bought kelewele for GH₵ 5.00.', 'money');
  assert.equal(dom.lines().length, 2);
});
