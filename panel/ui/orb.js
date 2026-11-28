// panel/ui/orb.js — Tactile MagicBox Mascot Vessel (wire-rim specs, hinged lid, sneakers, scroll-compact).

let visibilityBound = false;
let absorbTimer = null;

const MASCOT_SVG = `
<svg class="mascot-svg" viewBox="0 0 64 64" fill="none" aria-hidden="true">
  <g class="mascot-body-grp">
    <!-- Tiny sneakers -->
    <rect x="17" y="51" width="11" height="7" rx="3.5" fill="#ED644A" stroke="#1B1918" stroke-width="2.2"/>
    <rect x="36" y="51" width="11" height="7" rx="3.5" fill="#ED644A" stroke="#1B1918" stroke-width="2.2"/>
    <line x1="19" y1="56" x2="26" y2="56" stroke="#FFFFFF" stroke-width="1.6" stroke-linecap="round"/>
    <line x1="38" y1="56" x2="45" y2="56" stroke="#FFFFFF" stroke-width="1.6" stroke-linecap="round"/>
    <!-- Tactile crate body -->
    <rect x="12" y="21" width="40" height="31" rx="8" fill="#FFFFFF" stroke="#1B1918" stroke-width="2.4"/>
    <!-- Internal canopy green fill level -->
    <path d="M13.5 39 H50.5 V44 A6.5 6.5 0 0 1 44 50.5 H20 A6.5 6.5 0 0 1 13.5 44 Z" fill="#E7F6EE"/>
    <!-- Hinged top lid -->
    <g class="mascot-lid">
      <rect x="9" y="13" width="46" height="9" rx="4.5" fill="#2D9D67" stroke="#1B1918" stroke-width="2.4"/>
      <line x1="25" y1="17.5" x2="39" y2="17.5" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round"/>
    </g>
    <!-- Oversized wire-rim spectacles -->
    <circle cx="24" cy="34" r="6.5" fill="#FAF7F0" stroke="#1B1918" stroke-width="2.2"/>
    <circle cx="40" cy="34" r="6.5" fill="#FAF7F0" stroke="#1B1918" stroke-width="2.2"/>
    <line x1="30.5" y1="34" x2="33.5" y2="34" stroke="#1B1918" stroke-width="2.2"/>
    <!-- Calm eyes -->
    <g class="mascot-eyes--ok">
      <circle cx="24.5" cy="34" r="2.1" fill="#1B1918"/>
      <circle cx="40.5" cy="34" r="2.1" fill="#1B1918"/>
      <path d="M28.5 43 Q32 46 35.5 43" stroke="#1B1918" stroke-width="2.2" stroke-linecap="round"/>
    </g>
    <!-- Warning eyes -->
    <g class="mascot-eyes--warn">
      <line x1="22" y1="32" x2="26.5" y2="36" stroke="#B83E20" stroke-width="2.2" stroke-linecap="round"/>
      <line x1="26.5" y1="32" x2="22" y2="36" stroke="#B83E20" stroke-width="2.2" stroke-linecap="round"/>
      <line x1="38" y1="32" x2="42.5" y2="36" stroke="#B83E20" stroke-width="2.2" stroke-linecap="round"/>
      <line x1="42.5" y1="32" x2="38" y2="36" stroke="#B83E20" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M28.5 45 Q32 42 35.5 45" stroke="#1B1918" stroke-width="2.2" stroke-linecap="round"/>
    </g>
  </g>
</svg>`;

export function initOrb(container, scrollRoot = null, sentinel = null) {
  if (!container) return;
  container.innerHTML = '';

  const orb = document.createElement('div');
  orb.className = 'orb orb--idle';
  orb.innerHTML = `
    <div class="mascot-stage">
      ${MASCOT_SVG}
      <span class="orb-pending-dot" aria-hidden="true"></span>
      <div class="mascot-copy">
        <div class="mascot-brand">
          <h1 class="mascot-title">MAGICBOX.</h1>
          <span class="mascot-mood">Ready</span>
        </div>
        <span class="mascot-bubble">1-click capture · temp secrets · local files</span>
        <div class="mascot-byline">
          <span>by Pramit Datta</span>
          <span aria-hidden="true">·</span>
          <a class="mascot-byline__handle" href="https://github.com/Celestial-Pramit" target="_blank" rel="noopener noreferrer">@Celestial-Pramit</a>
        </div>
      </div>
    </div>
  `;
  container.appendChild(orb);

  if (!visibilityBound && typeof document !== 'undefined') {
    visibilityBound = true;
    const syncVisibility = () => document.body.classList.toggle('is-hidden', document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', syncVisibility);
    syncVisibility();
  }

  if (scrollRoot && sentinel && typeof IntersectionObserver !== 'undefined') {
    const io = new IntersectionObserver(
      (entries) => {
        const scrolled = !entries[0]?.isIntersecting;
        document.body.classList.toggle('is-scrolled', scrolled);
      },
      { root: scrollRoot, threshold: 0 }
    );
    io.observe(sentinel);
  }
}

export function setOrbState(container, { mode = 'idle', pending = false } = {}) {
  const orb = container?.querySelector('.orb');
  if (!orb) return;
  orb.classList.toggle('orb--idle', mode === 'idle');
  orb.classList.toggle('orb--drag', mode === 'drag');
  orb.classList.toggle('orb--warning', mode === 'warning');
  orb.classList.toggle('has-pending', Boolean(pending));

  const mood = orb.querySelector('.mascot-mood');
  const bubble = orb.querySelector('.mascot-bubble');
  if (mood && bubble) {
    if (mode === 'warning') {
      mood.textContent = 'Paused';
      bubble.hidden = true;
    } else if (mode === 'drag') {
      mood.textContent = 'Open!';
      bubble.hidden = false;
      bubble.textContent = 'Drop it right into the box';
    } else if (pending) {
      mood.textContent = 'Queued';
      bubble.hidden = false;
      bubble.textContent = 'Syncing queued items to disk…';
    } else {
      mood.textContent = 'Ready';
      bubble.hidden = false;
      bubble.textContent = '1-click capture · temp secrets · local files';
    }
  }
}

export function triggerOrbAbsorb(container) {
  const orb = container?.querySelector('.orb');
  if (!orb || document.body.classList.contains('no-anim')) return;
  if (absorbTimer) clearTimeout(absorbTimer);
  orb.classList.remove('orb--absorbing');
  void orb.offsetWidth;
  orb.classList.add('orb--absorbing');
  absorbTimer = setTimeout(() => {
    orb.classList.remove('orb--absorbing');
    absorbTimer = null;
  }, 400);
}

export function setAnimationsEnabled(enabled) {
  if (typeof document !== 'undefined') {
    document.body.classList.toggle('no-anim', !enabled);
  }
}
