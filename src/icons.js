const PATHS = {
  settings: '<path d="M3 7h4m4 0h10M3 17h10m4 0h4"/><circle cx="9" cy="7" r="2.5"/><circle cx="15" cy="17" r="2.5"/>',
  camera:
    '<path d="M3 8.6A1.6 1.6 0 0 1 4.6 7h2l1.2-2h8.4l1.2 2h2A1.6 1.6 0 0 1 21 8.6v8.8A1.6 1.6 0 0 1 19.4 19H4.6A1.6 1.6 0 0 1 3 17.4z"/><circle cx="12" cy="13" r="3.1"/>',
  aperture:
    '<circle cx="12" cy="12" r="8.6"/><path d="M12 3.4l4.3 7.4M20.6 12h-8.6M17.3 19.3L13 11.9M12 20.6l-4.3-7.4M3.4 12h8.6M6.7 4.7L11 12.1"/>',
  'arrow-left': '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  'arrow-right': '<path d="M5 12h14M13 6l6 6-6 6"/>',
  'chev-left': '<path d="M15 5l-7 7 7 7"/>',
  'chev-right': '<path d="M9 5l7 7-7 7"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  expand: '<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash:
    '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
  clip:
    '<path d="M16.5 7.5l-7.8 7.8a3 3 0 1 1-4.2-4.2l8.5-8.5a4.5 4.5 0 0 1 6.4 6.4l-8.5 8.5"/>',
  pull: '<circle cx="7" cy="12" r="3"/><path d="M10 12h10M16 8l4 4-4 4"/>',
  collapse: '<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/>',
};

export function icon(name, className = '') {
  const body = PATHS[name] || '';
  return `<svg class="icon ${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}
