(function () {
  'use strict';
  const MAX_TARGETS = 16;
  function integer(n, min, max) {
    return Number.isSafeInteger(n) && n >= min && n <= max;
  }
  function validate(budget, reserve, targets) {
    if (!integer(budget, 1, 720) || !integer(reserve, 0, budget))
      throw new Error('Enter 1–720 available minutes and a reserve no greater than available time.');
    if (!Array.isArray(targets) || !targets.length || targets.length > MAX_TARGETS)
      throw new Error('Enter between 1 and 16 targets.');
    targets.forEach((t, index) => {
      if (!t || typeof t.name !== 'string' || !t.name.trim() || t.name.trim().length > 80)
        throw new Error('Enter a target name (1–80 characters) for target ' + (index + 1) + '.');
      if (!integer(t.minutes, 1, 720) || !integer(t.priority, 1, 5))
        throw new Error('Enter valid whole minutes and a priority of 1–5 for target ' + (index + 1) + '.');
    });
  }
  function better(a, b) {
    if (!b) return true;
    if (a.priority !== b.priority) return a.priority > b.priority;
    if (a.indices.length !== b.indices.length) return a.indices.length > b.indices.length;
    if (a.minutes !== b.minutes) return a.minutes < b.minutes;
    for (let i = 0; i < a.indices.length; i++) {
      if (a.indices[i] !== b.indices[i]) return a.indices[i] < b.indices[i];
    }
    return false;
  }
  function plan(budget, reserve, targets) {
    validate(budget, reserve, targets);
    const capacity = budget - reserve;
    const states = new Array(capacity + 1).fill(null);
    states[0] = {minutes: 0, priority: 0, indices: []};
    // Reverse traversal ensures that no target can be selected twice.
    targets.forEach((t, i) => {
      for (let m = capacity; m >= t.minutes; m--) {
        const prior = states[m - t.minutes];
        if (!prior) continue;
        const next = {minutes: m, priority: prior.priority + t.priority, indices: [...prior.indices, i]};
        if (better(next, states[m])) states[m] = next;
      }
    });
    let best = states[0];
    for (const state of states) if (state && better(state, best)) best = state;
    const chosen = new Set(best.indices);
    return {minutes: best.minutes, priority: best.priority, reserved: reserve,
      remaining: capacity - best.minutes, selected: targets.filter((_, i) => chosen.has(i)),
      deferred: targets.filter((_, i) => !chosen.has(i))};
  }
  if (typeof module === 'object' && module.exports) module.exports = {plan};
  if (typeof document === 'undefined') return;
  const byId = id => document.getElementById(id);
  function mount() {
    const form = byId('session-planner');
    if (!form) return;
    const rows = byId('session-targets'), error = byId('session-error'), output = byId('session-output');
    const add = byId('session-add');
    let nextId = 0;
    function hideResult() {output.hidden = true; error.textContent = '';}
    function updateButtons() {
      const count = rows.children.length;
      add.disabled = count >= MAX_TARGETS;
      Array.from(rows.children).forEach((row, i) => {
        row.querySelector('legend').textContent = 'Target ' + (i + 1);
        const remove = row.querySelector('button');
        remove.disabled = count === 1;
        remove.setAttribute('aria-label', 'Remove target ' + (i + 1));
      });
    }
    function makeInput(label, attrs) {
      const parent = document.createElement('label');
      parent.textContent = label;
      const input = document.createElement('input');
      Object.keys(attrs).forEach(key => { input[key] = attrs[key]; });
      parent.append(input);
      return parent;
    }
    function addRow(focus) {
      if (rows.children.length >= MAX_TARGETS) return;
      const row = document.createElement('fieldset');
      row.className = 'session-target';
      row.append(document.createElement('legend'));
      const suffix = String(++nextId);
      const name = makeInput('Target name', {type: 'text', id:'target-name-'+suffix, maxLength:80, required:true, placeholder:'Your target', className:'target-name'});
      const minutes = makeInput('Total minutes', {type:'number', id:'target-minutes-'+suffix, min:1, max:720, step:1, required:true, className:'target-minutes'});
      const priority = makeInput('Priority (1–5)', {type:'number', id:'target-priority-'+suffix, min:1, max:5, step:1, value:'3', required:true, className:'target-priority'});
      const remove = document.createElement('button');
      remove.type = 'button'; remove.className = 'session-secondary'; remove.textContent = 'Remove';
      remove.addEventListener('click', () => { if (rows.children.length > 1) { row.remove(); hideResult(); updateButtons(); add.focus(); } });
      row.append(name, minutes, priority, remove);
      rows.append(row); updateButtons(); hideResult();
      if (focus) name.querySelector('input').focus();
    }
    function displayList(id, values, empty) {
      const list = byId(id); list.replaceChildren();
      if (!values.length) {
        const li = document.createElement('li'); li.textContent = empty; list.append(li); return;
      }
      values.forEach(t => {const li = document.createElement('li');
        li.textContent = t.name.trim() + ' — ' + t.minutes + ' min · priority ' + t.priority; list.append(li);});
    }
    form.addEventListener('input', hideResult);
    add.addEventListener('click', () => addRow(true));
    byId('session-clear').addEventListener('click', () => {
      form.reset(); rows.replaceChildren(); addRow(false); byId('session-budget').focus();
    });
    form.addEventListener('submit', event => {
      event.preventDefault(); hideResult();
      try {
        const targets = Array.from(rows.children, row => ({
          name: row.querySelector('.target-name').value,
          minutes: row.querySelector('.target-minutes').valueAsNumber,
          priority: row.querySelector('.target-priority').valueAsNumber
        }));
        const result = plan(byId('session-budget').valueAsNumber, byId('session-reserve').valueAsNumber, targets);
        byId('session-summary').textContent = result.minutes + ' minutes planned · ' + result.reserved +
          ' minutes reserved · ' + result.remaining + ' minutes unallocated · priority total ' + result.priority + '.';
        displayList('session-selected', result.selected, 'No target fits the current budget.');
        displayList('session-deferred', result.deferred, 'All targets fit.');
        output.hidden = false;
      } catch (e) { error.textContent = e.message; }
    });
    addRow(false); form.hidden = false;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, {once:true});
  else mount();
})();
