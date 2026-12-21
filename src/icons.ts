// Crisp 18x18 monochrome SVG icons matching Notion Desktop's exact visual weight & proportions.

function svg(body: string, size = 18): string {
  return `<svg class="n-ico" width="${size}" height="${size}" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export const ICONS = {
  sidebarToggle: svg(`<rect x="2" y="2.75" width="14" height="12.5" rx="2.2"/><line x1="6.5" y1="2.75" x2="6.5" y2="15.25"/>`),
  compose: svg(`<path d="M10.75 2.75H4a1.75 1.75 0 0 0-1.75 1.75v9.5A1.75 1.75 0 0 0 4 15.75h9.5a1.75 1.75 0 0 0 1.75-1.75V7.25"/><path d="M13 2.1a1.55 1.55 0 0 1 2.2 2.2L8.4 11.1l-2.9.7.7-2.9L13 2.1Z"/>`),
  search: svg(`<circle cx="8.1" cy="8.1" r="5.35"/><line x1="12.1" y1="12.1" x2="15.75" y2="15.75"/>`),
  home: svg(`<path d="M2.5 8.1 9 2.5l6.5 5.6"/><path d="M4.25 7V15.25h9.5V7"/><path d="M7.25 15.25v-4h3.5v4"/>`),
  chat: svg(`<path d="M3.4 3.6h11.2A1.4 1.4 0 0 1 16 5v7A1.4 1.4 0 0 1 14.6 13.4H7.3L3.65 15.9V13.4H3.4A1.4 1.4 0 0 1 2 12V5a1.4 1.4 0 0 1 1.4-1.4Z"/>`),
  library: svg(`<path d="M3.4 2.8v12.4"/><path d="M7.1 2.8v12.4"/><path d="M10.7 3.1 14.6 14.9"/>`),
  graph: svg(`<circle cx="4" cy="9" r="2"/><circle cx="13.5" cy="4.25" r="2"/><circle cx="13.5" cy="13.75" r="2"/><line x1="5.8" y1="8.1" x2="11.7" y2="5.15"/><line x1="5.8" y1="9.9" x2="11.7" y2="12.85"/><line x1="13.5" y1="6.25" x2="13.5" y2="11.75"/>`),
  database: svg(`<rect x="2.25" y="2.75" width="13.5" height="12.5" rx="2"/><line x1="2.25" y1="7" x2="15.75" y2="7"/><line x1="2.25" y1="11.25" x2="15.75" y2="11.25"/><line x1="7.25" y1="7" x2="7.25" y2="15.25"/>`),
  map: svg(`<path d="M2 4.2 6.5 2.5l5 1.7 4.5-1.7v11.3l-4.5 1.7-5-1.7-4.5 1.7V4.2Z"/><line x1="6.5" y1="2.5" x2="6.5" y2="13.8"/><line x1="11.5" y1="4.2" x2="11.5" y2="15.5"/>`),
  sparkle: svg(`<path d="M9 2 10.6 6.9 15.5 8.5 10.6 10.1 9 15 7.4 10.1 2.5 8.5 7.4 6.9 9 2Z"/>`),
  template: svg(`<rect x="2.25" y="2.5" width="13.5" height="13" rx="2"/><line x1="2.25" y1="6.5" x2="15.75" y2="6.5"/><line x1="7" y1="6.5" x2="7" y2="15.5"/>`),
  importMd: svg(`<path d="M9 2.5v8.5"/><path d="M5.6 8.1 9 11.5l3.4-3.4"/><path d="M2.8 12.75v1.65a1.1 1.1 0 0 0 1.1 1.1h10.2a1.1 1.1 0 0 0 1.1-1.1v-1.65"/>`),
  trash: svg(`<path d="M3 4.8h12"/><path d="M6.75 4.8V3.4A1.15 1.15 0 0 1 7.9 2.25h2.2a1.15 1.15 0 0 1 1.15 1.15v1.4"/><path d="M4.75 4.8 5.4 14.6a1.4 1.4 0 0 0 1.4 1.3h4.4a1.4 1.4 0 0 0 1.4-1.3l.65-9.8"/>`),
  star: svg(`<path d="M9 2.35 11.05 6.45l4.5.68-3.26 3.18.77 4.48L9 12.66l-4.06 2.13.77-4.48-3.26-3.18 4.5-.68L9 2.35Z"/>`),
  starFilled: `<svg class="n-ico" width="18" height="18" viewBox="0 0 18 18" fill="#eab308" stroke="#eab308" stroke-width="1.35" stroke-linejoin="round" aria-hidden="true"><path d="M9 2.35 11.05 6.45l4.5.68-3.26 3.18.77 4.48L9 12.66l-4.06 2.13.77-4.48-3.26-3.18 4.5-.68L9 2.35Z"/></svg>`,
  dots: svg(`<circle cx="3.75" cy="9" r="1.2" fill="currentColor" stroke="none"/><circle cx="9" cy="9" r="1.2" fill="currentColor" stroke="none"/><circle cx="14.25" cy="9" r="1.2" fill="currentColor" stroke="none"/>`),
  lock: svg(`<rect x="3.6" y="7.8" width="10.8" height="7.7" rx="1.75"/><path d="M6.2 7.8V5.6a2.8 2.8 0 0 1 5.6 0v2.2"/>`),
  unlock: svg(`<rect x="3.6" y="7.8" width="10.8" height="7.7" rx="1.75"/><path d="M6.2 7.8V5.6a2.8 2.8 0 0 1 5.45-.95"/>`),
  history: svg(`<path d="M2.8 9a6.2 6.2 0 1 0 1.5-4"/><path d="M2.8 3.1v2.5h2.5"/><path d="M9 5.6v3.7l2.5 1.7"/>`),
  copy: svg(`<rect x="5.9" y="5.9" width="9.6" height="9.6" rx="1.7"/><path d="M4.2 12.1h-.3A1.4 1.4 0 0 1 2.5 10.7V3.9a1.4 1.4 0 0 1 1.4-1.4h6.8a1.4 1.4 0 0 1 1.4 1.4v.3"/>`),
  duplicate: svg(`<rect x="2.5" y="2.5" width="8.7" height="8.7" rx="1.6"/><rect x="6.8" y="6.8" width="8.7" height="8.7" rx="1.6"/>`),
  image: svg(`<rect x="2.25" y="2.8" width="13.5" height="12.4" rx="2"/><circle cx="6.4" cy="6.7" r="1.25"/><path d="m2.8 13 3.65-3.65 2.8 2.8 2.25-2.25 3.65 3.1"/>`),
  help: svg(`<circle cx="9" cy="9" r="6.75"/><path d="M7 6.85a2.05 2.05 0 0 1 4 .75c0 1.35-1.95 1.7-1.95 2.9"/><circle cx="9" cy="13.2" r="0.7" fill="currentColor" stroke="none"/>`),
  chevronDown: svg(`<path d="M5 6.8 9 10.8l4-4"/>`, 15),
  chevronLeft: svg(`<path d="M11 4.8 6.8 9 11 13.2"/>`, 16),
  chevronRight: svg(`<path d="M7 4.8 11.2 9 7 13.2"/>`, 16),
  chevronDoubleRight: svg(`<path d="M4.5 5 8.5 9l-4 4"/><path d="M9.5 5 13.5 9l-4 4"/>`, 17),
  expand: svg(`<path d="M10.5 3.25h4.25V7.5"/><path d="M7.5 14.75H3.25V10.5"/><path d="M14.75 3.25 9.8 8.2"/><path d="M3.25 14.75 8.2 9.8"/>`, 16),
  plus: svg(`<line x1="9" y1="3.4" x2="9" y2="14.6"/><line x1="3.4" y1="9" x2="14.6" y2="9"/>`, 16),
  sun: svg(`<circle cx="9" cy="9" r="3.1"/><line x1="9" y1="2" x2="9" y2="3.7"/><line x1="9" y1="14.3" x2="9" y2="16"/><line x1="2" y1="9" x2="3.7" y2="9"/><line x1="14.3" y1="9" x2="16" y2="9"/><line x1="4.05" y1="4.05" x2="5.25" y2="5.25"/><line x1="12.75" y1="12.75" x2="13.95" y2="13.95"/><line x1="13.95" y1="4.05" x2="12.75" y2="5.25"/><line x1="5.25" y1="12.75" x2="4.05" y2="13.95"/>`),
  moon: svg(`<path d="M14.35 11.1A5.9 5.9 0 0 1 6.9 3.65a6.2 6.2 0 1 0 7.45 7.45Z"/>`),
  close: svg(`<line x1="4.5" y1="4.5" x2="13.5" y2="13.5"/><line x1="13.5" y1="4.5" x2="4.5" y2="13.5"/>`, 15),
  sidePeek: svg(`<rect x="2" y="2.75" width="14" height="12.5" rx="2.2"/><line x1="11" y1="2.75" x2="11" y2="15.25"/>`, 16),
  exportDoc: svg(`<path d="M9 11V2.5"/><path d="M5.6 5.9 9 2.5l3.4 3.4"/><path d="M2.8 12.75v1.65a1.1 1.1 0 0 0 1.1 1.1h10.2a1.1 1.1 0 0 0 1.1-1.1v-1.65"/>`),
  link: svg(`<path d="M7.5 10.5 10.5 7.5"/><path d="M9.6 12.6 7.8 14.4a3 3 0 0 1-4.2-4.2l1.8-1.8"/><path d="M8.4 5.4 10.2 3.6a3 3 0 0 1 4.2 4.2l-1.8 1.8"/>`),
  filter: svg(`<path d="M2.5 4.25h13"/><path d="M5 9h8"/><path d="M7.5 13.75h3"/>`, 16),
  sort: svg(`<path d="M6 3.5v11"/><path d="M3.5 6 6 3.5 8.5 6"/><path d="M12 14.5v-11"/><path d="M9.5 12 12 14.5 14.5 12"/>`, 16),
  arrowUp: svg(`<path d="M9 14V4"/><path d="M4.75 8.25 9 4l4.25 4.25"/>`, 15),
  arrowDown: svg(`<path d="M9 4v10"/><path d="M4.75 9.75 9 14l4.25-4.25"/>`, 15),
  calendar: svg(`<rect x="2.25" y="3.5" width="13.5" height="12" rx="2"/><line x1="2.25" y1="7.5" x2="15.75" y2="7.5"/><line x1="6" y1="2" x2="6" y2="4.8"/><line x1="12" y1="2" x2="12" y2="4.8"/>`, 15),
  hash: svg(`<line x1="7" y1="3" x2="5.5" y2="15"/><line x1="12.5" y1="3" x2="11" y2="15"/><line x1="3" y1="6.75" x2="15" y2="6.75"/><line x1="2.5" y1="11.25" x2="14.5" y2="11.25"/>`, 14),
  propStatus: svg(`<circle cx="9" cy="9" r="5.5" stroke-dasharray="2.4 2.4"/><circle cx="9" cy="9" r="2" fill="currentColor" stroke="none"/>`, 15),
  propSelect: svg(`<circle cx="9" cy="9" r="5.75"/><path d="M6.5 8.2 9 10.7l2.5-2.5"/>`, 15),
  propText: svg(`<line x1="3" y1="5.2" x2="15" y2="5.2"/><line x1="3" y1="9" x2="15" y2="9"/><line x1="3" y1="12.8" x2="10.5" y2="12.8"/>`, 14),
  pageDoc: svg(`<path d="M4.5 2.5h5.8L13.5 5.7v9.8a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1v-12a1 1 0 0 1 1-1Z"/><path d="M10.2 2.5v3.3h3.3"/><line x1="6.3" y1="9" x2="11.7" y2="9"/><line x1="6.3" y1="12" x2="10.2" y2="12"/>`, 18),
  arrowLeft: svg(`<line x1="14.5" y1="9" x2="3.5" y2="9"/><path d="M8 4.5 3.5 9 8 13.5"/>`, 19),
  cloud: svg(`<path d="M5.2 13.8h8.1a3.2 3.2 0 0 0 .5-6.36A4.6 4.6 0 0 0 4.9 6.6a3.4 3.4 0 0 0 .3 7.2Z"/>`, 18),
  inbox: svg(`<rect x="2.5" y="3.2" width="13" height="11.6" rx="2"/><path d="M2.5 10.2h3.7l1.3 1.8h3l1.3-1.8h3.7"/>`, 18),
  ennoiaLogo: `<svg class="ennoia-mark-svg" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <rect x="1" y="1" width="30" height="30" rx="8.5" fill="#232325" stroke="rgba(255,255,255,0.14)" stroke-width="1.2"/>
    <path d="M21.5 9.5H12.2C10.98 9.5 10 10.48 10 11.7V20.3C10 21.52 10.98 22.5 12.2 22.5H21.5" stroke="#F3F2EF" stroke-width="2.35" stroke-linecap="round" stroke-linejoin="round"/>
    <line x1="10.2" y1="16" x2="17.8" y2="16" stroke="#F3F2EF" stroke-width="2.35" stroke-linecap="round"/>
    <circle cx="21.5" cy="16" r="2.35" fill="#F3F2EF"/>
    <circle cx="21.5" cy="9.5" r="1.45" fill="#10B981"/>
  </svg>`,
};
