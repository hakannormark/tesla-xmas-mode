// Both worlds share the controls, never a renderer or a second set of models.
window.addEventListener('DOMContentLoaded', () => {
  const original = document.body.hasAttribute('data-original-world');
  const controls = [];
  function addSwitch(parent, launch) {
    if (!parent) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = launch ? 'launch-btn-secondary' : 'toggle-chip';
    button.dataset.worldSwitch = original ? 'winter' : 'original';
    if (!launch) button.style.cssText = 'width:100%;min-height:44px;margin-bottom:10px';
    button.onclick = () => {
      const current = new URL(location.href);
      const next = new URL(original ? './' : './original.html', current);
      next.search = current.search;
      next.hash = current.hash;
      if (!launch) {
        const demo = document.querySelector('[data-demo-panel]:not([hidden])');
        next.searchParams.delete(demo ? 'gps' : 'demo');
        next.searchParams.set(demo ? 'demo' : 'gps', '1');
      }
      location.assign(next);
    };
    controls.push(button);
    if (launch) parent.append(button);
    else parent.prepend(button);
  }
  addSwitch(document.querySelector('.launch-actions'), true);
  addSwitch(document.querySelector('.drawer-scroll'), false);
  function translate() {
    const sv = document.documentElement.lang === 'sv';
    const label = original
      ? (sv ? 'Byt till nya vintervärlden' : 'Switch to the new winter world')
      : (sv ? 'Byt till originalet' : 'Switch to the original');
    for (const button of controls) button.textContent = label;
  }
  translate();
  new MutationObserver(translate).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
});
