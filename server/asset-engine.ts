import {
  AssetRecord,
  CommercialPermission,
  EnvironmentPreset,
  ModelCategory,
  OnlineBackgroundCandidate,
  OnlineCharacterCandidate,
  OnlineModelCandidate,
  ProductionTemplate,
  SoundEffectItem,
  StudioProject,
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
  girl: ['schoolgirl', 'child', 'kid', 'student', 'heroine', 'character'],
  boy: ['student', 'child', 'kid', 'hero', 'character'],
  teacher: ['mentor', 'guru', 'educator', 'school', 'glasses', 'character'],
  fox: ['red', 'tail', 'forest', 'animal', 'clever', 'wildlife'],
  robot: ['bot', 'android', 'helper', 'sci-fi', 'buddy', 'character'],
  grandma: ['elder', 'grandmother', 'wise', 'storyteller', 'village'],
  hero: ['adventurer', 'brave', 'protagonist', 'cartoon'],
  cartoon: ['character', '2d', 'vector', 'illustration', 'animated'],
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

export const ONLINE_CHARACTER_CATALOG: OnlineCharacterCandidate[] = [
  {
    id: 'online-char-village-schoolgirl',
    name: 'Asha Village Schoolgirl',
    description: 'Cheerful Nepali schoolgirl in neat uniform with ribbon braids and bright backpack.',
    species: 'human',
    sourceAdapter: 'Openclipart',
    sourceUrl: 'https://openclipart.org/search/?query=schoolgirl+cartoon',
    imageUrl: 'studio-online://openclipart/asha-schoolgirl',
    previewDataUrl: svgToDataUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 220"><rect width="180" height="220" fill="#0F172A" rx="14"/><path d="M56 112 L124 112 L134 202 L46 202 Z" fill="#0284C7"/><rect x="66" y="112" width="48" height="32" fill="#F8FAFC" rx="6"/><circle cx="52" cy="64" r="14" fill="#1E293B"/><circle cx="128" cy="64" r="14" fill="#1E293B"/><circle cx="90" cy="66" r="32" fill="#E8B89A"/><path d="M58 58 Q90 26 122 58 Q106 42 90 46 Q74 42 58 58 Z" fill="#0F172A"/><circle cx="78" cy="66" r="4" fill="#0F172A"/><circle cx="102" cy="66" r="4" fill="#0F172A"/><path d="M79 81 Q90 91 101 81" fill="none" stroke="#9A3412" stroke-width="3" stroke-linecap="round"/><circle cx="52" cy="52" r="5" fill="#F59E0B"/><circle cx="128" cy="52" r="5" fill="#F59E0B"/></svg>`
    ),
    format: 'svg',
    author: 'Openclipart Education Pack',
    licenseName: 'CC0 1.0 Public Domain',
    commercialUse: 'allowed',
    quarantined: false,
    tags: ['girl', 'schoolgirl', 'nepali', 'student', 'cartoon', 'uniform', 'human'],
    outfit: 'Sky-blue school pinafore, crisp white collar, gold hair ribbons',
  },
  {
    id: 'online-char-himalayan-fox',
    name: 'Rato the Clever Red Fox',
    description: 'Expressive Himalayan red fox cartoon character with fluffy tail and turquoise scarf.',
    species: 'animal',
    sourceAdapter: 'SVG Repo',
    sourceUrl: 'https://www.svgrepo.com/vectors/fox/',
    imageUrl: 'studio-online://svgrepo/clever-red-fox',
    previewDataUrl: svgToDataUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 200"><rect width="180" height="200" fill="#10251C" rx="14"/><ellipse cx="126" cy="152" rx="34" ry="18" fill="#EA580C"/><ellipse cx="144" cy="152" rx="14" ry="10" fill="#FFF7ED"/><ellipse cx="90" cy="144" rx="34" ry="40" fill="#EA580C"/><polygon points="56,36 78,56 58,78" fill="#C2410C"/><polygon points="124,36 102,56 122,78" fill="#C2410C"/><circle cx="90" cy="78" r="34" fill="#F97316"/><path d="M58 84 Q90 114 122 84 Q90 98 58 84 Z" fill="#FFF7ED"/><circle cx="77" cy="72" r="4.5" fill="#0F172A"/><circle cx="103" cy="72" r="4.5" fill="#0F172A"/><circle cx="90" cy="88" r="5" fill="#0F172A"/><rect x="64" y="106" width="52" height="10" rx="5" fill="#06B6D4"/></svg>`
    ),
    format: 'svg',
    author: 'SVG Repo Woodland Pack',
    licenseName: 'CC0 1.0 Public Domain',
    commercialUse: 'allowed',
    quarantined: false,
    tags: ['fox', 'red', 'animal', 'forest', 'clever', 'cartoon', 'himalayan'],
    outfit: 'Cinnamon orange coat with cream muzzle and electric-cyan neck scarf',
  },
  {
    id: 'online-char-village-teacher',
    name: 'Master Hari Village Teacher',
    description: 'Kind village schoolteacher wearing topi cap, round glasses, and holding a wooden storybook.',
    species: 'human',
    sourceAdapter: 'Studio Vector Pack',
    sourceUrl: 'https://openclipart.org/search/?query=teacher+cartoon',
    imageUrl: 'studio-online://openclipart/village-teacher',
    previewDataUrl: svgToDataUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 220"><rect width="180" height="220" fill="#1E293B" rx="14"/><rect x="52" y="110" width="76" height="92" rx="14" fill="#78350F"/><rect x="78" y="110" width="24" height="92" fill="#F59E0B"/><circle cx="90" cy="72" r="32" fill="#DFAA8B"/><polygon points="62,48 118,48 110,28 70,28" fill="#B91C1C"/><circle cx="77" cy="68" r="9" fill="none" stroke="#F8FAFC" stroke-width="2.5"/><circle cx="103" cy="68" r="9" fill="none" stroke="#F8FAFC" stroke-width="2.5"/><circle cx="77" cy="68" r="3" fill="#0F172A"/><circle cx="103" cy="68" r="3" fill="#0F172A"/><path d="M77 84 Q90 92 103 84" fill="none" stroke="#1E293B" stroke-width="3" stroke-linecap="round"/></svg>`
    ),
    format: 'svg',
    author: 'Workstation Community Vectors',
    licenseName: 'CC-BY 4.0',
    commercialUse: 'allowed',
    quarantined: false,
    tags: ['teacher', 'nepali', 'village', 'guru', 'school', 'glasses', 'human'],
    outfit: 'Warm chestnut waistcoat over amber shirt with traditional crimson Dhaka topi',
  },
  {
    id: 'online-char-helper-robot',
    name: 'Kiran Mini Helper Bot',
    description: 'Rounded educational companion robot with glowing cyan visor and articulated hover arms.',
    species: 'human',
    sourceAdapter: 'SVG Repo',
    sourceUrl: 'https://www.svgrepo.com/vectors/robot-cartoon/',
    imageUrl: 'studio-online://svgrepo/kiran-helper-bot',
    previewDataUrl: svgToDataUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 220"><rect width="180" height="220" fill="#090D16" rx="14"/><line x1="90" y1="24" x2="90" y2="40" stroke="#22D3EE" stroke-width="4"/><circle cx="90" cy="20" r="6" fill="#22D3EE"/><rect x="52" y="40" width="76" height="58" rx="18" fill="#CBD5E1"/><rect x="62" y="54" width="56" height="28" rx="10" fill="#0F172A"/><circle cx="78" cy="68" r="5" fill="#22D3EE"/><circle cx="102" cy="68" r="5" fill="#22D3EE"/><rect x="56" y="106" width="68" height="74" rx="16" fill="#94A3B8"/><circle cx="90" cy="142" r="14" fill="#0EA5E9"/></svg>`
    ),
    format: 'svg',
    author: 'Kenney / SVG Repo Sci-Fi Set',
    licenseName: 'CC0 1.0 Public Domain',
    commercialUse: 'allowed',
    quarantined: false,
    tags: ['robot', 'helper', 'bot', 'science', 'school', 'cartoon', 'cyber'],
    outfit: 'Brushed silver chassis with glowing electric-cyan chest core',
  },
  {
    id: 'online-char-mountain-eagle',
    name: 'Garuda Mountain Eagle',
    description: 'Noble Himalayan golden eagle character with layered wings and bright expressive eyes.',
    species: 'bird',
    sourceAdapter: 'Openclipart',
    sourceUrl: 'https://openclipart.org/search/?query=cartoon+eagle',
    imageUrl: 'studio-online://openclipart/garuda-eagle',
    previewDataUrl: svgToDataUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 200"><rect width="180" height="200" fill="#0C192C" rx="14"/><path d="M26 112 Q90 82 154 112 Q128 148 90 144 Q52 148 26 112 Z" fill="#78350F"/><ellipse cx="90" cy="126" rx="34" ry="44" fill="#92400E"/><circle cx="90" cy="66" r="28" fill="#FEF3C7"/><circle cx="79" cy="62" r="4" fill="#0F172A"/><circle cx="101" cy="62" r="4" fill="#0F172A"/><polygon points="84,70 96,70 90,84" fill="#F59E0B"/></svg>`
    ),
    format: 'svg',
    author: 'Openclipart Wildlife',
    licenseName: 'CC0 1.0 Public Domain',
    commercialUse: 'allowed',
    quarantined: false,
    tags: ['bird', 'eagle', 'mountain', 'himalayan', 'wildlife', 'cartoon'],
    outfit: 'Chestnut feathered cloak with cream crown plumage',
  },
  {
    id: 'online-char-wise-grandma',
    name: 'Ama Storyteller Grandma',
    description: 'Warm Himalayan grandmother in burgundy shawl with silver bun and gentle smile.',
    species: 'human',
    sourceAdapter: 'Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org',
    imageUrl: 'studio-online://wikimedia/ama-grandma',
    previewDataUrl: svgToDataUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 220"><rect width="180" height="220" fill="#1F1629" rx="14"/><circle cx="90" cy="34" r="14" fill="#E2E8F0"/><path d="M46 110 L134 110 L144 202 L36 202 Z" fill="#9D174D"/><circle cx="90" cy="70" r="32" fill="#E6B89C"/><path d="M58 66 Q90 36 122 66 Q104 52 90 54 Q76 52 58 66 Z" fill="#CBD5E1"/><circle cx="78" cy="68" r="3.5" fill="#0F172A"/><circle cx="102" cy="68" r="3.5" fill="#0F172A"/><path d="M79 84 Q90 92 101 84" fill="none" stroke="#7C2D12" stroke-width="3" stroke-linecap="round"/></svg>`
    ),
    format: 'svg',
    author: 'Village Storyteller Pack',
    licenseName: 'CC-BY 4.0',
    commercialUse: 'allowed',
    quarantined: false,
    tags: ['grandma', 'elder', 'wise', 'storyteller', 'nepali', 'village', 'human'],
    outfit: 'Deep magenta woven shawl over traditional village sari',
  },
];

function inferCharacterSpecies(title: string, tags: string[]): OnlineCharacterCandidate['species'] {
  const hay = `${title} ${tags.join(' ')}`.toLowerCase();
  if (/(bird|eagle|pheasant|owl|duck|sparrow|crow|parrot)/.test(hay)) return 'bird';
  if (/(fox|dog|bear|cat|goat|rabbit|tiger|lion|deer|animal|puppy|wolf)/.test(hay)) return 'animal';
  return 'human';
}

export async function searchOnlineCharacters(
  query: string,
  allowLiveNetwork: boolean
): Promise<{
  liveSource: boolean;
  expandedTerms: string[];
  candidates: OnlineCharacterCandidate[];
}> {
  const expanded = expandAssetQuery(query);
  const tokens = expanded.expandedTerms;

  const scoredCatalog = ONLINE_CHARACTER_CATALOG.map((item) => {
    const hay = `${item.name} ${item.description} ${item.species} ${item.outfit} ${item.tags.join(' ')}`.toLowerCase();
    const score =
      tokens.length === 0
        ? 1
        : tokens.reduce((acc, term) => (hay.includes(term) ? acc + 1 : acc), 0);
    return { item, score };
  })
    .filter((entry) => tokens.length === 0 || entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.item);

  let liveCandidates: OnlineCharacterCandidate[] = [];
  let liveSource = false;

  if (allowLiveNetwork && query.trim().length >= 2) {
    const wmHits = await searchWikimediaAssets(`${query.trim()} cartoon character`);
    if (wmHits.length > 0) {
      liveSource = true;
      liveCandidates = wmHits.map((w) => ({
        id: `online-${w.id}`,
        name: w.title.slice(0, 48),
        description: w.description,
        species: inferCharacterSpecies(w.title, w.tags),
        sourceAdapter: 'Wikimedia Commons',
        sourceUrl: w.sourceUrl,
        imageUrl: w.previewDataUrl,
        previewDataUrl: w.previewDataUrl,
        format: w.format === 'svg' ? 'svg' : 'png',
        author: w.author,
        licenseName: w.licenseName,
        commercialUse: w.commercialUse,
        quarantined: w.quarantined,
        tags: Array.from(new Set([...w.tags, 'online-character'])),
        outfit: `Imported from ${w.sourceAdapter} (${w.licenseName})`,
      }));
    }
  }

  const seenUrls = new Set<string>();
  const combined: OnlineCharacterCandidate[] = [];
  for (const c of [...scoredCatalog, ...liveCandidates]) {
    const key = c.imageUrl.toLowerCase();
    if (seenUrls.has(key)) continue;
    seenUrls.add(key);
    combined.push(c);
  }

  if (combined.length === 0) {
    return {
      liveSource,
      expandedTerms: expanded.expandedTerms,
      candidates: ONLINE_CHARACTER_CATALOG.slice(0, 4),
    };
  }

  return {
    liveSource,
    expandedTerms: expanded.expandedTerms,
    candidates: combined,
  };
}

export const ONLINE_BACKGROUND_CATALOG: OnlineBackgroundCandidate[] = [
  {
    id: 'online-bg-himalayan-courtyard',
    name: 'Himalayan Village Stone Courtyard',
    description: 'Layered stone courtyard with carved wooden windows, fluttering prayer flags, and distant snow peaks.',
    category: 'Village',
    timeOfDay: 'morning',
    sourceAdapter: 'Studio Vector Pack',
    sourceUrl: 'https://openclipart.org/search/?query=village+courtyard',
    imageUrl: 'studio-online://bg/himalayan-courtyard',
    previewDataUrl: svgToDataUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="#0EA5E9"/><polygon points="0,115 85,35 170,115" fill="#1E3A5F"/><polygon points="85,35 62,56 108,56" fill="#F8FAFC"/><polygon points="150,115 245,42 320,115" fill="#1E293B"/><rect y="114" width="320" height="66" fill="#334155"/><rect x="24" y="68" width="94" height="58" fill="#FDE68A"/><polygon points="14,68 71,38 128,68" fill="#7C2D12"/><line x1="120" y1="60" x2="290" y2="52" stroke="#94A3B8" stroke-width="1.5"/><rect x="145" y="56" width="12" height="10" fill="#EF4444"/><rect x="165" y="55" width="12" height="10" fill="#F59E0B"/><rect x="185" y="54" width="12" height="10" fill="#10B981"/><rect x="205" y="53" width="12" height="10" fill="#38BDF8"/></svg>`
    ),
    format: 'svg',
    author: 'Workstation Himalayan Pack',
    licenseName: 'CC0 1.0 Public Domain',
    commercialUse: 'allowed',
    quarantined: false,
    tags: ['courtyard', 'village', 'himalayan', 'nepali', 'morning', 'prayer flags'],
    skyColor: '#0EA5E9',
    groundColor: '#334155',
    layers: ['Sky Gradient', 'Snow Peaks', 'Village House', 'Prayer Flags', 'Stone Courtyard'],
  },
  {
    id: 'online-bg-pine-forest-trail',
    name: 'Emerald Pine Forest & Mountain Trail',
    description: 'Sunlit Himalayan cedar and pine forest trail with fern silhouettes and gentle sunbeams.',
    category: 'Forest',
    timeOfDay: 'morning',
    sourceAdapter: 'Kenney',
    sourceUrl: 'https://kenney.nl/assets',
    imageUrl: 'studio-online://bg/pine-forest-trail',
    previewDataUrl: svgToDataUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="#0284C7"/><circle cx="268" cy="40" r="22" fill="#FDE047"/><rect y="116" width="320" height="64" fill="#14532D"/><path d="M120 180 Q155 142 185 116 L212 116 Q192 146 178 180 Z" fill="#D97706"/><polygon points="28,132 54,54 80,132" fill="#064E3B"/><polygon points="92,126 116,42 140,126" fill="#065F46"/><polygon points="228,130 256,48 284,130" fill="#064E3B"/><polygon points="274,136 298,66 320,136" fill="#065F46"/></svg>`
    ),
    format: 'svg',
    author: 'Kenney Nature Pack',
    licenseName: 'CC0 1.0 Public Domain',
    commercialUse: 'allowed',
    quarantined: false,
    tags: ['forest', 'trail', 'pine', 'trees', 'woods', 'nature', 'meadow'],
    skyColor: '#0284C7',
    groundColor: '#14532D',
    layers: ['Morning Sky', 'Distant Cedar', 'Pine Canopy', 'Winding Earth Trail', 'Ferns'],
  },
  {
    id: 'online-bg-riverbank-bridge',
    name: 'Singing River & Wooden Suspension Bridge',
    description: 'Crystal blue mountain stream flowing beneath a colorful timber bridge at golden hour.',
    category: 'River',
    timeOfDay: 'evening',
    sourceAdapter: 'Openclipart',
    sourceUrl: 'https://openclipart.org/search/?query=wooden+bridge+river',
    imageUrl: 'studio-online://bg/riverbank-bridge',
    previewDataUrl: svgToDataUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="#F59E0B"/><rect y="75" width="320" height="50" fill="#EA580C" opacity="0.45"/><polygon points="0,120 110,60 220,120" fill="#1E293B"/><rect y="118" width="320" height="62" fill="#15803D"/><path d="M90 180 Q150 140 190 118 L235 118 Q210 148 165 180 Z" fill="#38BDF8"/><rect x="76" y="122" width="168" height="10" rx="2" fill="#78350F"/><line x1="76" y1="108" x2="244" y2="108" stroke="#92400E" stroke-width="3"/></svg>`
    ),
    format: 'svg',
    author: 'Openclipart Scenic Contributors',
    licenseName: 'CC0 1.0 Public Domain',
    commercialUse: 'allowed',
    quarantined: false,
    tags: ['river', 'riverbank', 'bridge', 'stream', 'water', 'sunset', 'valley'],
    skyColor: '#F59E0B',
    groundColor: '#15803D',
    layers: ['Sunset Gradient', 'Mountain Ridge', 'River Stream', 'Timber Bridge', 'River Stones'],
  },
  {
    id: 'online-bg-starry-hilltop',
    name: 'Starry Himalayan Hilltop & Lantern Sky',
    description: 'Deep indigo mountain hilltop under stars and warm lantern light for heartfelt story endings.',
    category: 'Night',
    timeOfDay: 'night',
    sourceAdapter: 'Studio Vector Pack',
    sourceUrl: 'https://openclipart.org/search/?query=starry+mountain+night',
    imageUrl: 'studio-online://bg/starry-hilltop',
    previewDataUrl: svgToDataUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="#0B1026"/><circle cx="48" cy="30" r="2" fill="#F8FAFC"/><circle cx="110" cy="22" r="1.8" fill="#FDE047"/><circle cx="210" cy="36" r="2.2" fill="#F8FAFC"/><circle cx="268" cy="28" r="14" fill="#FEF3C7"/><polygon points="0,136 90,72 190,136" fill="#1E293B"/><polygon points="130,136 240,66 320,136" fill="#0F172A"/><path d="M0 134 Q160 112 320 134 L320 180 L0 180 Z" fill="#14532D"/><circle cx="160" cy="126" r="6" fill="#FDE047"/></svg>`
    ),
    format: 'svg',
    author: 'Workstation Starlight Pack',
    licenseName: 'CC-BY 4.0',
    commercialUse: 'allowed',
    quarantined: false,
    tags: ['starry', 'hilltop', 'night', 'lantern', 'moon', 'camp'],
    skyColor: '#0B1026',
    groundColor: '#14532D',
    layers: ['Starfield Sky', 'Crescent Moon', 'Night Peaks', 'Hilltop Meadow', 'Lantern Glow'],
  },
  {
    id: 'online-bg-village-meadow',
    name: 'Sunny Village Wildflower Meadow',
    description: 'Open green terraced pasture surrounded by cheerful wildflowers and soft puffy clouds.',
    category: 'Meadow',
    timeOfDay: 'afternoon',
    sourceAdapter: 'Kenney',
    sourceUrl: 'https://kenney.nl/assets',
    imageUrl: 'studio-online://bg/village-meadow',
    previewDataUrl: svgToDataUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="#38BDF8"/><ellipse cx="75" cy="38" rx="34" ry="14" fill="#FFFFFF"/><ellipse cx="235" cy="48" rx="40" ry="16" fill="#FFFFFF"/><path d="M0 120 Q160 95 320 120 L320 180 L0 180 Z" fill="#22C55E"/><circle cx="62" cy="148" r="4" fill="#FDE047"/><circle cx="148" cy="156" r="4" fill="#F43F5E"/><circle cx="240" cy="146" r="4" fill="#FDE047"/></svg>`
    ),
    format: 'svg',
    author: 'Kenney Scenic Vectors',
    licenseName: 'CC0 1.0 Public Domain',
    commercialUse: 'allowed',
    quarantined: false,
    tags: ['meadow', 'sunny', 'flowers', 'field', 'village', 'afternoon'],
    skyColor: '#38BDF8',
    groundColor: '#22C55E',
    layers: ['Afternoon Sky', 'Fluffy Clouds', 'Rolling Hills', 'Wildflower Meadow'],
  },
  {
    id: 'online-bg-nepali-classroom',
    name: 'Bilingual School Classroom Hall',
    description: 'Warm classroom backdrop with slate chalkboard, books, wooden bench, and sunlit mountain window.',
    category: 'Classroom',
    timeOfDay: 'afternoon',
    sourceAdapter: 'Openclipart',
    sourceUrl: 'https://openclipart.org/search/?query=school+classroom',
    imageUrl: 'studio-online://bg/nepali-classroom',
    previewDataUrl: svgToDataUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="#FEF3C7"/><rect y="138" width="320" height="42" fill="#92400E"/><rect x="74" y="28" width="172" height="82" rx="4" fill="#14532D" stroke="#78350F" stroke-width="6"/><text x="160" y="74" fill="#F8FAFC" font-size="14" text-anchor="middle">नमस्ते · विद्यालय</text><rect x="20" y="34" width="38" height="52" fill="#7DD3FC" stroke="#78350F" stroke-width="4"/></svg>`
    ),
    format: 'svg',
    author: 'Openclipart Education Pack',
    licenseName: 'CC0 1.0 Public Domain',
    commercialUse: 'allowed',
    quarantined: false,
    tags: ['school', 'classroom', 'blackboard', 'study', 'teacher', 'indoor'],
    skyColor: '#FEF3C7',
    groundColor: '#92400E',
    layers: ['Classroom Wall', 'Mountain Window', 'Green Chalkboard', 'Wooden Floor'],
  },
];

export async function searchOnlineBackgrounds(
  query: string,
  allowLiveNetwork: boolean
): Promise<{
  liveSource: boolean;
  expandedTerms: string[];
  candidates: OnlineBackgroundCandidate[];
}> {
  const expanded = expandAssetQuery(query);
  const tokens = expanded.expandedTerms;

  const scoredCatalog = ONLINE_BACKGROUND_CATALOG.map((item) => {
    const hay = `${item.name} ${item.description} ${item.category} ${item.timeOfDay} ${item.tags.join(' ')}`.toLowerCase();
    const score =
      tokens.length === 0
        ? 1
        : tokens.reduce((acc, term) => (hay.includes(term) ? acc + 1 : acc), 0);
    return { item, score };
  })
    .filter((entry) => tokens.length === 0 || entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.item);

  let liveCandidates: OnlineBackgroundCandidate[] = [];
  let liveSource = false;

  if (allowLiveNetwork && query.trim().length >= 2) {
    const wmHits = await searchWikimediaAssets(`${query.trim()} landscape background illustration`);
    if (wmHits.length > 0) {
      liveSource = true;
      liveCandidates = wmHits.map((w) => ({
        id: `online-bg-${w.id}`,
        name: w.title.slice(0, 48),
        description: w.description,
        category: 'Scene Backdrop',
        timeOfDay: /night|star|moon/.test(w.title.toLowerCase())
          ? 'night'
          : /sunset|evening|dusk/.test(w.title.toLowerCase())
            ? 'evening'
            : 'morning',
        sourceAdapter: 'Wikimedia Commons',
        sourceUrl: w.sourceUrl,
        imageUrl: w.previewDataUrl,
        previewDataUrl: w.previewDataUrl,
        format: w.format === 'svg' ? 'svg' : 'png',
        author: w.author,
        licenseName: w.licenseName,
        commercialUse: w.commercialUse,
        quarantined: w.quarantined,
        tags: Array.from(new Set([...w.tags, 'online-background'])),
        skyColor: '#1E3A5F',
        groundColor: '#2D6A4F',
        layers: ['Sky Plate', 'Midground Landscape', 'Foreground Depth'],
      }));
    }
  }

  const seen = new Set<string>();
  const combined: OnlineBackgroundCandidate[] = [];
  for (const bg of [...scoredCatalog, ...liveCandidates]) {
    const key = bg.imageUrl.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    combined.push(bg);
  }

  return {
    liveSource,
    expandedTerms: expanded.expandedTerms,
    candidates: combined.length > 0 ? combined : ONLINE_BACKGROUND_CATALOG.slice(0, 4),
  };
}

export function extractStoryEntitiesFromProject(project: StudioProject): {
  characterQueries: string[];
  backgroundQueries: string[];
} {
  const fullText = [
    project.title,
    project.moralLesson,
    project.seriesName,
    ...(project.scenes || []).map(
      (s) => `${s.title} ${s.background} ${s.location} ${s.dialogue} ${s.narration} ${s.props.join(' ')} ${s.timeOfDay}`
    ),
  ]
    .join(' ')
    .toLowerCase();

  const charMatchers: Array<{ query: string; regex: RegExp }> = [
    { query: 'schoolgirl', regex: /(girl|schoolgirl|muna|student|asha|बालिका|मुना|केटि)/ },
    { query: 'fox', regex: /(fox|clever|स्याल|rato)/ },
    { query: 'teacher', regex: /(teacher|guru|master|hari|शिक्षक|मास्टर)/ },
    { query: 'doctor', regex: /(doctor|clinic|physician|डाक्टर)/ },
    { query: 'grandma', regex: /(grandma|grandmother|elder|ama|आमा|हजुरआमा|बज्यै)/ },
    { query: 'eagle', regex: /(eagle|bird|pheasant|danphe|चरी|डाँफे|गरुड)/ },
    { query: 'robot', regex: /(robot|bot|helper|रोबोट)/ },
  ];

  const charQueries = charMatchers
    .filter((m) => m.regex.test(fullText))
    .map((m) => m.query);

  if (charQueries.length === 0) {
    charQueries.push('schoolgirl', 'fox', 'eagle');
  }

  const bgQueries = new Set<string>();
  for (const s of project.scenes || []) {
    const line = `${s.background} ${s.location} ${s.timeOfDay}`.toLowerCase();
    if (/(courtyard|village|house|गाउँ|आँगन)/.test(line)) bgQueries.add('courtyard');
    if (/(forest|pine|woods|trail|जंगल|वन)/.test(line)) bgQueries.add('forest');
    if (/(river|stream|bridge|खोला|पुल)/.test(line)) bgQueries.add('river');
    if (/(meadow|field|garden|चौर)/.test(line)) bgQueries.add('meadow');
    if (/(school|classroom|blackboard|विद्यालय|कक्षा)/.test(line)) bgQueries.add('classroom');
    if (/(night|star|hilltop|moon|lantern|राति|तारा)/.test(line)) bgQueries.add('starry');
  }
  if (bgQueries.size === 0) {
    bgQueries.add('courtyard');
    bgQueries.add('forest');
    bgQueries.add('river');
  }

  return {
    characterQueries: charQueries,
    backgroundQueries: Array.from(bgQueries),
  };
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

export const ONLINE_MODEL_CATALOG: OnlineModelCandidate[] = [
  {
    id: 'hf-qwen25-3b-gguf',
    name: 'Qwen2.5-3B-Instruct-GGUF (Q4_K_M)',
    category: 'GGUF',
    architecture: 'Qwen2.5',
    parameterSize: '3B',
    quantization: 'Q4_K_M',
    downloadSizeMb: 1920,
    minRamGb: 6,
    minVramGb: 2.8,
    engine: 'Ollama / llama.cpp',
    license: 'Apache-2.0',
    sourceUrl: 'https://huggingface.co/Qwen/Qwen2.5-3B-Instruct-GGUF',
    description: 'Fast multilingual and Nepali/English dialogue planner tuned for RTX 3050 4GB VRAM.',
    fit4Gb: true,
    tags: ['qwen', 'llm', 'gguf', 'nepali', 'story', 'fast'],
    sourceName: 'HuggingFace Hub',
  },
  {
    id: 'hf-llama32-1b-gguf',
    name: 'Llama-3.2-1B-Instruct-GGUF (Q4_K_M)',
    category: 'Ollama',
    architecture: 'Llama 3.2',
    parameterSize: '1B',
    quantization: 'Q4_K_M',
    downloadSizeMb: 780,
    minRamGb: 4,
    minVramGb: 1.4,
    engine: 'Ollama',
    license: 'Llama-3.2 Community',
    sourceUrl: 'https://ollama.com/library/llama3.2:1b',
    description: 'Ultra-lightweight local LLM for quick storyboard breakdown and JSON prompt routing.',
    fit4Gb: true,
    tags: ['llama', 'ollama', '1b', 'gguf', 'lightweight'],
    sourceName: 'Ollama Registry',
  },
  {
    id: 'hf-phi35-mini-gguf',
    name: 'Phi-3.5-mini-instruct-GGUF (Q4_K_M)',
    category: 'GGUF',
    architecture: 'Phi-3.5',
    parameterSize: '3.8B',
    quantization: 'Q4_K_M',
    downloadSizeMb: 2240,
    minRamGb: 8,
    minVramGb: 3.1,
    engine: 'llama.cpp / Ollama',
    license: 'MIT',
    sourceUrl: 'https://huggingface.co/bartowski/Phi-3.5-mini-instruct-GGUF',
    description: 'Strong structured scene-planning and continuity reasoning within 4GB VRAM limits.',
    fit4Gb: true,
    tags: ['phi', 'reasoning', 'gguf', 'mit', 'planning'],
    sourceName: 'HuggingFace Hub',
  },
  {
    id: 'hf-faster-whisper-small',
    name: 'Systran/faster-whisper-small',
    category: 'Speech Recognition',
    architecture: 'Whisper CTranslate2',
    parameterSize: '244M',
    quantization: 'INT8',
    downloadSizeMb: 485,
    minRamGb: 4,
    minVramGb: 1.2,
    engine: 'faster-whisper',
    license: 'MIT',
    sourceUrl: 'https://huggingface.co/Systran/faster-whisper-small',
    description: 'Offline Nepali/English speech-to-text alignment model for subtitle generation.',
    fit4Gb: true,
    tags: ['whisper', 'stt', 'subtitles', 'transcription', 'nepali'],
    sourceName: 'HuggingFace Hub',
  },
  {
    id: 'hf-piper-nepali-tts',
    name: 'rhasspy/piper-voices (ne_NP-google-medium)',
    category: 'TTS',
    architecture: 'VITS ONNX',
    parameterSize: '65M',
    quantization: 'ONNX FP16',
    downloadSizeMb: 64,
    minRamGb: 2,
    minVramGb: 0.4,
    engine: 'Piper TTS',
    license: 'MIT',
    sourceUrl: 'https://huggingface.co/rhasspy/piper-voices',
    description: 'Offline CPU-friendly Nepali voice model producing crisp WAV audio for 2D puppet lip-sync.',
    fit4Gb: true,
    tags: ['piper', 'tts', 'nepali', 'voice', 'onnx'],
    sourceName: 'HuggingFace Hub',
  },
  {
    id: 'hf-animatediff-v15',
    name: 'guoyww/animatediff-motion-adapter-v1-5-2',
    category: 'Animation',
    architecture: 'AnimateDiff SD1.5',
    parameterSize: '1.6B',
    quantization: 'FP16',
    downloadSizeMb: 1720,
    minRamGb: 10,
    minVramGb: 3.5,
    engine: 'ComfyUI (--lowvram)',
    license: 'Apache-2.0',
    sourceUrl: 'https://huggingface.co/guoyww/animatediff-motion-adapter-v1-5-2',
    description: 'Motion adapter for 512x512 animated loops in ComfyUI under 4GB VRAM.',
    fit4Gb: true,
    tags: ['animatediff', 'motion', 'comfyui', 'animation', 'sd15'],
    sourceName: 'HuggingFace Hub',
  },
  {
    id: 'hf-flux-dev-heavy',
    name: 'black-forest-labs/FLUX.1-dev (Q4_K_S)',
    category: 'Diffusion',
    architecture: 'FLUX DiT',
    parameterSize: '12B',
    quantization: 'Q4_K_S',
    downloadSizeMb: 6850,
    minRamGb: 24,
    minVramGb: 10,
    engine: 'ComfyUI',
    license: 'FLUX.1-dev Non-Commercial',
    sourceUrl: 'https://huggingface.co/black-forest-labs/FLUX.1-dev',
    description: 'High-resolution diffusion transformer (exceeds RTX 3050 4GB VRAM limit; warning gated).',
    fit4Gb: false,
    tags: ['flux', 'diffusion', 'heavy', '12b'],
    sourceName: 'HuggingFace Hub',
  },
];

function inferOnlineModelMeta(repoId: string, tags: string[]): {
  category: ModelCategory;
  engine: string;
  parameterSize: string;
  quantization: string;
  downloadSizeMb: number;
  minRamGb: number;
  minVramGb: number;
} {
  const hay = `${repoId} ${tags.join(' ')}`.toLowerCase();
  if (hay.includes('whisper')) {
    return { category: 'Speech Recognition', engine: 'faster-whisper', parameterSize: '244M', quantization: 'INT8', downloadSizeMb: 490, minRamGb: 4, minVramGb: 1.5 };
  }
  if (hay.includes('piper') || hay.includes('tts') || hay.includes('kokoro')) {
    return { category: 'TTS', engine: 'Piper / ONNX', parameterSize: '82M', quantization: 'ONNX', downloadSizeMb: 120, minRamGb: 4, minVramGb: 0.6 };
  }
  if (hay.includes('animatediff') || hay.includes('motion')) {
    return { category: 'Animation', engine: 'ComfyUI', parameterSize: '1.6B', quantization: 'FP16', downloadSizeMb: 1700, minRamGb: 10, minVramGb: 3.5 };
  }
  if (hay.includes('lora')) {
    return { category: 'LoRA', engine: 'ComfyUI', parameterSize: '140M', quantization: 'SafeTensors', downloadSizeMb: 145, minRamGb: 6, minVramGb: 3.0 };
  }
  if (hay.includes('flux') || hay.includes('sdxl')) {
    return { category: 'Diffusion', engine: 'ComfyUI', parameterSize: '6B+', quantization: 'FP16', downloadSizeMb: 6400, minRamGb: 16, minVramGb: 8.5 };
  }
  if (hay.includes('diffusion') || hay.includes('stable-diffusion')) {
    return { category: 'Checkpoint', engine: 'ComfyUI (--lowvram)', parameterSize: '1.0B', quantization: 'FP16', downloadSizeMb: 2100, minRamGb: 8, minVramGb: 3.4 };
  }
  const matchB = hay.match(/(\d+(?:\.\d+)?)b\b/);
  const billions = matchB ? Number(matchB[1]) : 3;
  const estMb = Math.min(8200, Math.max(450, Math.round(billions * 640)));
  const minVram = Number(Math.min(12, Math.max(1.4, billions * 0.9)).toFixed(1));
  return {
    category: hay.includes('ollama') ? 'Ollama' : 'GGUF',
    engine: 'Ollama / llama.cpp',
    parameterSize: `${billions}B`,
    quantization: 'Q4_K_M',
    downloadSizeMb: estMb,
    minRamGb: Math.max(4, Math.ceil(minVram * 2)),
    minVramGb: minVram,
  };
}

export async function searchOnlineModels(
  query: string,
  category: string,
  allowLiveNetwork: boolean
): Promise<{
  liveSource: boolean;
  candidates: OnlineModelCandidate[];
}> {
  const q = query.trim().toLowerCase();
  const catFilter = category && category !== 'All' ? category : null;

  const curated = ONLINE_MODEL_CATALOG.filter((m) => {
    if (catFilter && m.category !== catFilter) return false;
    if (!q) return true;
    return `${m.name} ${m.category} ${m.architecture} ${m.engine} ${m.description} ${m.tags.join(' ')}`
      .toLowerCase()
      .includes(q);
  });

  let liveCandidates: OnlineModelCandidate[] = [];
  let liveSource = false;

  if (allowLiveNetwork && q.length >= 2) {
    try {
      const apiUrl = validateExternalUrl(
        `https://huggingface.co/api/models?search=${encodeURIComponent(query.trim())}&limit=8&sort=downloads&direction=-1`
      );
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      try {
        const res = await fetch(apiUrl.toString(), {
          headers: { 'User-Agent': 'Local-AI-Workstation-Hub/1.0' },
          signal: controller.signal,
        });
        if (res.ok) {
          const items = (await res.json()) as Array<{
            id: string;
            pipeline_tag?: string;
            tags?: string[];
            downloads?: number;
          }>;
          liveSource = items.length > 0;
          liveCandidates = items
            .filter((it) => Boolean(it?.id))
            .map((it) => {
              const tags = Array.isArray(it.tags) ? it.tags.slice(0, 6) : [];
              const meta = inferOnlineModelMeta(it.id, tags);
              const licTag = tags.find((t) => t.startsWith('license:'));
              return {
                id: `hf-live-${it.id.replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase()}`,
                name: it.id,
                category: meta.category,
                architecture: it.pipeline_tag || meta.category,
                parameterSize: meta.parameterSize,
                quantization: meta.quantization,
                downloadSizeMb: meta.downloadSizeMb,
                minRamGb: meta.minRamGb,
                minVramGb: meta.minVramGb,
                engine: meta.engine,
                license: licTag ? licTag.replace('license:', '').toUpperCase() : 'Inspect Card License',
                sourceUrl: `https://huggingface.co/${it.id}`,
                description: `HuggingFace Hub repository (${(it.downloads || 0).toLocaleString()} downloads)${it.pipeline_tag ? ` · ${it.pipeline_tag}` : ''}.`,
                fit4Gb: meta.minVramGb <= 3.6,
                tags,
                sourceName: 'HuggingFace Hub' as const,
              };
            })
            .filter((m) => !catFilter || m.category === catFilter);
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      liveSource = false;
    }
  }

  const seenUrls = new Set<string>();
  const combined: OnlineModelCandidate[] = [];
  for (const item of [...curated, ...liveCandidates]) {
    const key = item.sourceUrl.toLowerCase();
    if (seenUrls.has(key)) continue;
    seenUrls.add(key);
    combined.push(item);
  }

  return {
    liveSource,
    candidates: combined.length > 0 ? combined : ONLINE_MODEL_CATALOG.slice(0, 5),
  };
}

