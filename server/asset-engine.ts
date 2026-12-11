import {
  AssetRecord,
  CommercialPermission,
  EnvironmentPreset,
  ProductionTemplate,
  SoundEffectItem,
} from '../src/types/workstation.js';
import { sha256Buffer, validateExternalUrl } from './security.js';

export interface SvgSanitizeResult {
  safe: boolean;
  sanitizedSvg: string;
  rejectedReasons: string[];
}

export function sanitizeSvgContent(rawSvg: string): SvgSanitizeResult {
  const rejectedReasons: string[] = [];
  if (!rawSvg || typeof rawSvg !== 'string') {
    return { safe: false, sanitizedSvg: '', rejectedReasons: ['Empty SVG payload'] };
  }
  const trimmed = rawSvg.trim();
  if (!/<svg[\s>]/i.test(trimmed)) {
    return { safe: false, sanitizedSvg: '', rejectedReasons: ['Missing root <svg> element'] };
  }

  let cleaned = trimmed;

  const dangerousTagRegex = /<(script|foreignObject|iframe|object|embed|applet|meta|link)\b[^>]*>[\s\S]*?<\/\1>|<(script|foreignObject|iframe|object|embed|applet|meta|link)\b[^>]*\/?>/gi;
  if (dangerousTagRegex.test(cleaned)) {
    rejectedReasons.push('Blocked unsafe executable or embedded tag (<script>/<foreignObject>/<iframe>)');
    cleaned = cleaned.replace(dangerousTagRegex, '');
  }

  const eventHandlerRegex = /\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
  if (eventHandlerRegex.test(cleaned)) {
    rejectedReasons.push('Removed inline event handler attribute (on*)');
    cleaned = cleaned.replace(eventHandlerRegex, '');
  }

  const unsafeUriRegex = /(?:href|xlink:href|src)\s*=\s*["']\s*(?:javascript:|vbscript:|data:text\/html|https?:\/\/)/gi;
  if (unsafeUriRegex.test(cleaned)) {
    rejectedReasons.push('Blocked unsafe javascript:/external URI reference');
    cleaned = cleaned.replace(unsafeUriRegex, 'href="#blocked"');
  }

  const safe = rejectedReasons.length === 0;
  return { safe, sanitizedSvg: cleaned, rejectedReasons };
}

export function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function classifyLicenseCommercial(licenseName: string | null | undefined): {
  commercialUse: CommercialPermission;
  quarantined: boolean;
  modificationAllowed: boolean;
} {
  const norm = (licenseName || '').toLowerCase();
  if (!norm || norm.includes('unknown') || norm.includes('unclear') || norm.includes('unverified')) {
    return { commercialUse: 'unknown_quarantined', quarantined: true, modificationAllowed: false };
  }
  if (norm.includes('nc') || norm.includes('noncommercial') || norm.includes('non-commercial')) {
    return { commercialUse: 'restricted', quarantined: false, modificationAllowed: !norm.includes('nd') };
  }
  if (
    norm.includes('cc0') ||
    norm.includes('public domain') ||
    norm.includes('pd') ||
    norm.includes('mit') ||
    norm.includes('apache') ||
    norm.includes('cc-by') ||
    norm.includes('cc by')
  ) {
    return { commercialUse: 'allowed', quarantined: false, modificationAllowed: !norm.includes('nd') };
  }
  return { commercialUse: 'unknown_quarantined', quarantined: true, modificationAllowed: false };
}

const SYNONYM_MAP: Record<string, string[]> = {
  doctor: ['physician', 'clinic', 'stethoscope', 'medical', 'coat', 'glasses'],
  village: ['cottage', 'rural', 'nepali', 'hut', 'countryside', 'folk'],
  nepali: ['himalayan', 'nepal', 'mountain', 'village', 'dhaka', 'traditional'],
  dog: ['puppy', 'canine', 'pet', 'animal', 'brown'],
  bird: ['avian', 'pheasant', 'sparrow', 'wing', 'feather'],
  forest: ['trees', 'woods', 'pine', 'nature', 'river', 'mountain'],
  river: ['stream', 'water', 'bridge', 'valley'],
  school: ['classroom', 'blackboard', 'desk', 'chalkboard', 'education'],
  funny: ['cartoon', 'comic', 'cheerful', 'expressive'],
  house: ['home', 'building', 'roof', 'cottage'],
};

export function expandAssetQuery(rawQuery: string): {
  original: string;
  expandedTerms: string[];
  detectedStyle: string;
} {
  const tokens = rawQuery
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2);

  const expanded = new Set<string>(tokens);
  for (const t of tokens) {
    const syns = SYNONYM_MAP[t];
    if (syns) syns.forEach((s) => expanded.add(s));
  }

  const detectedStyle = tokens.includes('cartoon') || tokens.includes('funny') || tokens.includes('cute')
    ? 'Flat 2D Cartoon Vector'
    : 'Clean Storybook Illustration';

  return {
    original: rawQuery,
    expandedTerms: Array.from(expanded),
    detectedStyle,
  };
}

function makeVectorAsset(params: {
  id: string;
  title: string;
  description: string;
  category: AssetRecord['category'];
  style: string;
  orientation: AssetRecord['orientation'];
  sourceAdapter: AssetRecord['sourceAdapter'];
  sourceUrl: string;
  author: string;
  licenseName: string;
  attributionText: string;
  tags: string[];
  collection: string;
  svg: string;
  status?: AssetRecord['status'];
}): AssetRecord {
  const lic = classifyLicenseCommercial(params.licenseName);
  const hash = sha256Buffer(params.svg);
  return {
    id: params.id,
    title: params.title,
    description: params.description,
    category: params.category,
    format: 'svg',
    style: params.style,
    orientation: params.orientation,
    sourceAdapter: params.sourceAdapter,
    sourceUrl: params.sourceUrl,
    author: params.author,
    licenseName: params.licenseName,
    attributionText: params.attributionText,
    commercialUse: lic.commercialUse,
    modificationAllowed: lic.modificationAllowed,
    redistributionNote: lic.quarantined
      ? 'Quarantined until license is explicitly verified by user.'
      : 'Verified free license; keep attribution entry in project credits.',
    quarantined: lic.quarantined,
    sanitized: true,
    sha256: hash,
    fileSizeBytes: Buffer.byteLength(params.svg, 'utf8'),
    animationSuitable: true,
    tags: params.tags,
    previewDataUrl: svgToDataUrl(params.svg),
    localPath: params.status === 'downloaded' ? `D:\\AI-Workstation-Hub\\Workspaces\\Assets\\${params.id}.svg` : null,
    collection: params.collection,
    favorite: false,
    usageCount: 0,
    status: lic.quarantined ? 'quarantined' : params.status || 'catalog',
    downloadedAt: params.status === 'downloaded' ? new Date().toISOString() : null,
  };
}

export const INITIAL_ASSET_CATALOG: AssetRecord[] = [
  makeVectorAsset({
    id: 'asset-village-doctor',
    title: 'Funny Village Doctor (White Coat & Glasses)',
    description: 'Middle-aged cartoon village doctor with round face, spectacles, stethoscope, and cheerful smile.',
    category: 'character',
    style: '2D Flat Cartoon',
    orientation: 'portrait',
    sourceAdapter: 'Openclipart',
    sourceUrl: 'https://openclipart.org/search/?query=cartoon+doctor',
    author: 'Openclipart Community Pack',
    licenseName: 'CC0 1.0 Public Domain',
    attributionText: 'CC0 Public Domain — No attribution legally required; credit Studio Vector Pack optionally.',
    tags: ['doctor', 'funny', 'village', 'man', 'glasses', 'coat', 'medical', 'character'],
    collection: 'Village Characters',
    status: 'downloaded',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 220"><rect width="180" height="220" fill="#111827" rx="12"/><rect x="52" y="108" width="76" height="92" rx="14" fill="#F8FAFC"/><rect x="78" y="108" width="24" height="92" fill="#38BDF8"/><circle cx="90" cy="70" r="34" fill="#F3C6A5"/><circle cx="77" cy="66" r="10" fill="none" stroke="#1E293B" stroke-width="3"/><circle cx="103" cy="66" r="10" fill="none" stroke="#1E293B" stroke-width="3"/><line x1="87" y1="66" x2="93" y2="66" stroke="#1E293B" stroke-width="3"/><circle cx="77" cy="66" r="2.5" fill="#0F172A"/><circle cx="103" cy="66" r="2.5" fill="#0F172A"/><path d="M78 83 Q90 93 102 83" fill="none" stroke="#7C2D12" stroke-width="3" stroke-linecap="round"/><path d="M64 114 Q90 144 116 114" fill="none" stroke="#475569" stroke-width="4"/></svg>`,
  }),
  makeVectorAsset({
    id: 'asset-brown-dog',
    title: 'Cute Talking Brown Dog',
    description: 'Friendly brown puppy character with floppy ears and warm collar suitable for children stories.',
    category: 'animal',
    style: '2D Flat Cartoon',
    orientation: 'square',
    sourceAdapter: 'SVG Repo',
    sourceUrl: 'https://www.svgrepo.com/vectors/dog/',
    author: 'SVG Repo CC0 Collection',
    licenseName: 'CC0 1.0 Public Domain',
    attributionText: 'CC0 Public Domain vector puppy.',
    tags: ['dog', 'puppy', 'brown', 'cute', 'talking', 'animal', 'pet', 'children'],
    collection: 'Animals & Pets',
    status: 'downloaded',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 180"><rect width="180" height="180" fill="#132A1E" rx="12"/><ellipse cx="90" cy="126" rx="34" ry="32" fill="#92400E"/><ellipse cx="48" cy="72" rx="12" ry="26" fill="#78350F"/><ellipse cx="132" cy="72" rx="12" ry="26" fill="#78350F"/><circle cx="90" cy="74" r="32" fill="#B45309"/><circle cx="78" cy="66" r="4" fill="#0F172A"/><circle cx="102" cy="66" r="4" fill="#0F172A"/><ellipse cx="90" cy="80" rx="8" ry="5" fill="#1E293B"/><path d="M80 90 Q90 98 100 90" fill="none" stroke="#451A03" stroke-width="3"/><rect x="66" y="102" width="48" height="8" rx="4" fill="#EF4444"/></svg>`,
  }),
  makeVectorAsset({
    id: 'asset-nepali-house',
    title: 'Traditional Nepali Village House',
    description: 'Mud-and-ochre Nepali hillside cottage with slate roof, carved wooden window, and courtyard.',
    category: 'background',
    style: 'Layered Vector Scene',
    orientation: 'landscape',
    sourceAdapter: 'Studio Vector Pack',
    sourceUrl: 'https://github.com/local-ai-workstation/assets',
    author: 'Workstation Himalayan Pack',
    licenseName: 'CC-BY 4.0',
    attributionText: 'Traditional Nepali Village House by Workstation Himalayan Pack (CC-BY 4.0).',
    tags: ['nepali', 'village', 'house', 'cottage', 'himalayan', 'traditional', 'background'],
    collection: 'Nepali Environments',
    status: 'downloaded',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="#1E3A5F"/><polygon points="0,125 80,55 170,125" fill="#284B70"/><polygon points="140,125 235,45 320,125" fill="#1D3557"/><rect y="125" width="320" height="55" fill="#2D6A4F"/><rect x="95" y="88" width="130" height="62" fill="#FDE68A"/><rect x="95" y="128" width="130" height="22" fill="#B45309"/><polygon points="80,88 160,52 240,88" fill="#7C2D12"/><rect x="148" y="112" width="24" height="38" fill="#451A03"/><rect x="112" y="100" width="20" height="18" fill="#78350F"/><rect x="188" y="100" width="20" height="18" fill="#78350F"/></svg>`,
  }),
  makeVectorAsset({
    id: 'asset-forest-river-mountains',
    title: 'Green Forest with River and Mountains',
    description: 'Layered pine forest, winding Himalayan river, and snow-capped mountain backdrop.',
    category: 'background',
    style: 'Parallax Background',
    orientation: 'landscape',
    sourceAdapter: 'Kenney',
    sourceUrl: 'https://kenney.nl/assets',
    author: 'Kenney / Studio Remix',
    licenseName: 'CC0 1.0 Public Domain',
    attributionText: 'CC0 Public Domain layered landscape.',
    tags: ['forest', 'river', 'mountains', 'green', 'trees', 'nature', 'background'],
    collection: 'Nature & Forests',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="#0EA5E9"/><polygon points="20,120 105,35 190,120" fill="#334155"/><polygon points="105,35 84,56 126,56" fill="#F8FAFC"/><polygon points="140,120 230,42 315,120" fill="#1E293B"/><rect y="118" width="320" height="62" fill="#15803D"/><path d="M120 180 Q155 145 175 118 L205 118 Q195 148 180 180 Z" fill="#38BDF8"/><polygon points="45,130 60,82 75,130" fill="#064E3B"/><polygon points="255,132 270,84 285,132" fill="#064E3B"/></svg>`,
  }),
  makeVectorAsset({
    id: 'asset-classroom-blackboard',
    title: 'School Classroom with Blackboard',
    description: 'Bright school classroom interior with green chalkboard, Nepali welcome letters, and wooden desks.',
    category: 'background',
    style: '2D Cartoon Interior',
    orientation: 'landscape',
    sourceAdapter: 'Openclipart',
    sourceUrl: 'https://openclipart.org/search/?query=classroom+blackboard',
    author: 'Openclipart Education Pack',
    licenseName: 'CC0 1.0 Public Domain',
    attributionText: 'CC0 Public Domain classroom scene.',
    tags: ['school', 'classroom', 'blackboard', 'chalkboard', 'desk', 'education', 'background'],
    collection: 'School & City',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="#FEF3C7"/><rect y="138" width="320" height="42" fill="#92400E"/><rect x="65" y="28" width="190" height="84" rx="4" fill="#14532D" stroke="#78350F" stroke-width="6"/><text x="160" y="75" fill="#F8FAFC" font-size="16" text-anchor="middle">नमस्ते · ABC</text><rect x="75" y="126" width="60" height="24" fill="#B45309"/><rect x="185" y="126" width="60" height="24" fill="#B45309"/></svg>`,
  }),
  makeVectorAsset({
    id: 'asset-cartoon-bird',
    title: 'Cartoon Bird with Expressive Eyes',
    description: 'Vibrant mountain bird prop/character with large expressive eyes and layered wing.',
    category: 'animal',
    style: '2D Flat Cartoon',
    orientation: 'square',
    sourceAdapter: 'SVG Repo',
    sourceUrl: 'https://www.svgrepo.com/vectors/cartoon-bird/',
    author: 'SVG Repo Nature Pack',
    licenseName: 'CC-BY 4.0',
    attributionText: 'Cartoon Bird by SVG Repo Nature Pack (CC-BY 4.0).',
    tags: ['bird', 'cartoon', 'expressive', 'eyes', 'wing', 'animal', 'character'],
    collection: 'Animals & Pets',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 180"><rect width="180" height="180" fill="#0F172A" rx="12"/><ellipse cx="90" cy="102" rx="38" ry="32" fill="#0284C7"/><circle cx="96" cy="70" r="24" fill="#38BDF8"/><polygon points="118,68 136,74 118,80" fill="#F59E0B"/><circle cx="102" cy="65" r="7" fill="#FFFFFF"/><circle cx="104" cy="65" r="3.5" fill="#0F172A"/><ellipse cx="74" cy="102" rx="18" ry="11" fill="#10B981"/></svg>`,
  }),
  makeVectorAsset({
    id: 'asset-lantern-prop',
    title: 'Glowing Mountain Lantern Prop',
    description: 'Reusable cartoon brass lantern prop for evening and night forest scenes.',
    category: 'prop',
    style: '2D Cartoon Prop',
    orientation: 'square',
    sourceAdapter: 'Kenney',
    sourceUrl: 'https://kenney.nl/assets',
    author: 'Kenney Props',
    licenseName: 'CC0 1.0 Public Domain',
    attributionText: 'CC0 Public Domain prop.',
    tags: ['lantern', 'light', 'prop', 'night', 'object'],
    collection: 'Props & Objects',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 140"><rect width="140" height="140" fill="#0B1120" rx="12"/><path d="M54 32 Q70 16 86 32" fill="none" stroke="#F59E0B" stroke-width="4"/><rect x="46" y="34" width="48" height="10" rx="3" fill="#B45309"/><rect x="50" y="44" width="40" height="54" rx="6" fill="#FDE047"/><rect x="44" y="98" width="52" height="12" rx="4" fill="#B45309"/></svg>`,
  }),
  makeVectorAsset({
    id: 'asset-unclear-license-sample',
    title: 'Unverified Community Sprite (Quarantine Demo)',
    description: 'Sample external sprite missing a clear SPDX license — automatically quarantined until verified.',
    category: 'sprite',
    style: 'Sprite Sheet',
    orientation: 'square',
    sourceAdapter: 'Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org',
    author: 'Unknown Uploader',
    licenseName: 'Unclear / Unverified License',
    attributionText: 'License unclear — commercial use blocked.',
    tags: ['sprite', 'quarantine', 'example'],
    collection: 'Quarantine Review',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 140"><rect width="140" height="140" fill="#27272A" rx="12"/><circle cx="70" cy="70" r="30" fill="#F59E0B"/></svg>`,
  }),
];

export const INITIAL_ENVIRONMENTS: EnvironmentPreset[] = [
  {
    id: 'env-nepali-village',
    name: 'Nepali Hillside Village',
    category: 'Village',
    timeOfDay: 'morning',
    weather: 'clear',
    season: 'spring',
    layers: ['Sky Gradient', 'Himalayan Peaks', 'Terraced Fields', 'Village Houses', 'Stone Pathway'],
    props: ['Traditional House', 'Prayer Flags', 'Clay Water Pot'],
    skyColor: '#1E4D6B',
    groundColor: '#2D6A4F',
  },
  {
    id: 'env-school-classroom',
    name: 'Village School Classroom',
    category: 'Classroom',
    timeOfDay: 'afternoon',
    weather: 'clear',
    season: 'autumn',
    layers: ['Wall & Window', 'Blackboard', 'Bookshelf', 'Student Desks'],
    props: ['Blackboard', 'Storybook', 'Wooden Bell'],
    skyColor: '#FEF3C7',
    groundColor: '#92400E',
  },
  {
    id: 'env-pine-forest-river',
    name: 'Pine Forest & Singing River',
    category: 'Forest',
    timeOfDay: 'afternoon',
    weather: 'breeze',
    season: 'monsoon',
    layers: ['Clouds', 'Snow Peaks', 'Pine Ridge', 'River Stream', 'Foreground Ferns'],
    props: ['Wooden Bridge', 'River Stones', 'Lantern'],
    skyColor: '#0EA5E9',
    groundColor: '#15803D',
  },
  {
    id: 'env-village-clinic',
    name: 'Village Health Post',
    category: 'Hospital',
    timeOfDay: 'morning',
    weather: 'clear',
    season: 'spring',
    layers: ['Clinic Backdrop', 'Medicine Cabinet', 'Examination Bench'],
    props: ['Stethoscope', 'First Aid Box', 'Chair'],
    skyColor: '#E0F2FE',
    groundColor: '#475569',
  },
];

export const INITIAL_SOUND_LIBRARY: SoundEffectItem[] = [
  { id: 'sfx-footsteps', name: 'Soft Grass Footsteps', category: 'footsteps', license: 'CC0 1.0', author: 'Workstation Audio Pack', attribution: 'CC0 Public Domain', durationSec: 2.0, frequencyHz: 180, localReady: true },
  { id: 'sfx-birds', name: 'Himalayan Morning Birds', category: 'birds', license: 'CC0 1.0', author: 'Workstation Audio Pack', attribution: 'CC0 Public Domain', durationSec: 4.5, frequencyHz: 1240, localReady: true },
  { id: 'sfx-river', name: 'Gentle Mountain Stream', category: 'water', license: 'CC0 1.0', author: 'Workstation Audio Pack', attribution: 'CC0 Public Domain', durationSec: 6.0, frequencyHz: 340, localReady: true },
  { id: 'sfx-wind', name: 'Valley Breeze Ambience', category: 'wind', license: 'CC0 1.0', author: 'Workstation Audio Pack', attribution: 'CC0 Public Domain', durationSec: 5.0, frequencyHz: 240, localReady: true },
  { id: 'sfx-school-bell', name: 'Classroom Bell Chime', category: 'school', license: 'CC-BY 4.0', author: 'Freesound Studio Contributors', attribution: 'Classroom Bell by Freesound Contributors (CC-BY 4.0)', durationSec: 1.8, frequencyHz: 880, localReady: true },
  { id: 'sfx-laughter', name: 'Happy Children Giggle', category: 'laughter', license: 'CC0 1.0', author: 'Workstation Audio Pack', attribution: 'CC0 Public Domain', durationSec: 1.5, frequencyHz: 660, localReady: true },
];

export async function searchWikimediaAssets(query: string): Promise<AssetRecord[]> {
  const apiUrl = validateExternalUrl(
    `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
      `${query} filetype:bitmap|drawing`
    )}&gsrlimit=6&prop=imageinfo&iiprop=url|extmetadata|mime|size&format=json&origin=*`
  );
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(apiUrl.toString(), {
      headers: { 'User-Agent': 'Local-AI-Workstation-Hub/1.0' },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            pageid: number;
            title: string;
            imageinfo?: Array<{
              url: string;
              descriptionurl: string;
              mime: string;
              size: number;
              extmetadata?: {
                LicenseShortName?: { value?: string };
                Artist?: { value?: string };
              };
            }>;
          }
        >;
      };
    };
    const pages = Object.values(data.query?.pages || {});
    const out: AssetRecord[] = [];
    for (const p of pages) {
      const info = p.imageinfo?.[0];
      if (!info) continue;
      const cleanTitle = p.title.replace(/^File:/, '').replace(/\.[^.]+$/, '');
      const licenseName = (info.extmetadata?.LicenseShortName?.value || 'Unknown').replace(/<[^>]+>/g, '');
      const author = (info.extmetadata?.Artist?.value || 'Wikimedia Contributor').replace(/<[^>]+>/g, '').slice(0, 80);
      const lic = classifyLicenseCommercial(licenseName);
      const format: AssetRecord['format'] = info.mime?.includes('svg') ? 'svg' : 'png';
      out.push({
        id: `wm-${p.pageid}`,
        title: cleanTitle,
        description: `Retrieved from Wikimedia Commons (${info.mime || 'image'}).`,
        category: 'prop',
        format,
        style: 'Repository Asset',
        orientation: 'square',
        sourceAdapter: 'Wikimedia Commons',
        sourceUrl: info.descriptionurl || info.url,
        author,
        licenseName,
        attributionText: `${cleanTitle} by ${author} (${licenseName}) via Wikimedia Commons`,
        commercialUse: lic.commercialUse,
        modificationAllowed: lic.modificationAllowed,
        redistributionNote: lic.quarantined
          ? 'License unclear/unverified — quarantined by default.'
          : 'Check attribution requirements before commercial export.',
        quarantined: lic.quarantined,
        sanitized: format !== 'svg',
        sha256: sha256Buffer(info.url),
        fileSizeBytes: info.size || 0,
        animationSuitable: true,
        tags: query.toLowerCase().split(/\s+/).slice(0, 5),
        previewDataUrl: info.url,
        localPath: null,
        collection: 'Wikimedia Search',
        favorite: false,
        usageCount: 0,
        status: lic.quarantined ? 'quarantined' : 'catalog',
        downloadedAt: null,
      });
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export const INITIAL_PRODUCTION_TEMPLATES: ProductionTemplate[] = [
  {
    id: 'tpl-nepali-moral-tale',
    name: 'Nepali Village Moral Tale',
    category: 'Cultural & Children Stories',
    language: 'bilingual',
    aspectRatio: '16:9',
    targetDurationSec: 24,
    genre: 'Children Moral Adventure',
    moralLesson: 'Honesty, sharing, and kindness strengthen the entire village.',
    description: 'Four-scene 16:9 widescreen bilingual village story with Muna, Bhalu Dai, and gentle mountain ambience.',
    recommendedCharacters: ['rig-muna-girl', 'rig-bhalu-bear'],
    storyStarter: 'नमस्ते साथीहरू! आज गाउँको बाटोमा मुनाले एउटा चम्किलो लालटिन भेट्टाइन्।\nMuna and Bhalu Dai ask the village doctor who lost the glowing lantern.\nTogether they return it safely and share warm tea under the courtyard sky.',
  },
  {
    id: 'tpl-himalayan-wildlife',
    name: 'Himalayan Forest & River Discovery',
    category: 'Nature & Wildlife',
    language: 'english',
    aspectRatio: '16:9',
    targetDurationSec: 20,
    genre: 'Nature Discovery',
    moralLesson: 'Every creature in the pine forest protects the singing mountain stream.',
    description: 'Layered parallax forest adventure highlighting animals, river soundscapes, and clean visual continuity.',
    recommendedCharacters: ['rig-bhalu-bear', 'rig-danphe-bird'],
    storyStarter: 'High in the emerald pine forest, Danphe spots pebbles blocking the singing river.\nBhalu Dai carefully lifts the stones while Danphe cheers from a cedar branch.\nCrystal water flows again for every thirsty seedling and bird.',
  },
  {
    id: 'tpl-village-school-science',
    name: 'Village School Curiosity Episode',
    category: 'Educational & Classroom',
    language: 'nepali',
    aspectRatio: '16:9',
    targetDurationSec: 24,
    genre: 'Educational Story',
    moralLesson: 'Asking curious questions helps everyone learn together.',
    description: 'Classroom blackboard setup in Nepali Devanagari with structured 2-shot and close-up reactions.',
    recommendedCharacters: ['rig-muna-girl', 'rig-danphe-bird'],
    storyStarter: 'आज विद्यालयको कालोपाटीमा इन्द्रेणी कसरी बन्छ भन्ने प्रश्न लेखिएको छ।\nमुना र साथीहरूले घाम र पानीको सानो प्रयोग गरेर सात रङ देख्छन्।\nसिक्ने रमाइलो कहिल्यै सकिँदैन!',
  },
  {
    id: 'tpl-short-folk-reel',
    name: 'Vertical 9:16 Bilingual Folk Reel',
    category: 'Shorts & Vertical Video',
    language: 'bilingual',
    aspectRatio: '9:16',
    targetDurationSec: 16,
    genre: 'Short Fable',
    moralLesson: 'Small acts of care create big smiles.',
    description: 'Fast-paced vertical 9:16 cartoon reel tuned for 60s/16s mobile stories with crisp bilingual captions.',
    recommendedCharacters: ['rig-muna-girl', 'rig-danphe-bird'],
    storyStarter: 'हेर त! सानो चरीको पखेटामा आज चिसो हावा लागेको छ।\nMuna shares her warm scarf beside the courtyard lantern.\nKindness warms every cold mountain evening!',
  },
];

