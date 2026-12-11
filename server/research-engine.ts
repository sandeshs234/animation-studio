import { ResearchDossier, ResearchFinding, StudioProject } from '../src/types/workstation.js';
import { validateExternalUrl } from './security.js';

const CURATED_RESEARCH_TOPICS: ResearchFinding[] = [
  {
    id: 'res-nepali-village-life',
    title: 'Nepali Mid-Hill Village Architecture & Daily Props',
    summary:
      'Traditional Nepali hillside homes blend sun-baked ochre mud walls, carved wooden windows (Ankhi Jhyal), slate roofs, stone courtyards (Aangan), and copper water vessels (Gagri). Including prayer flags and terraced millet/rice fields adds authentic warmth to cartoon backgrounds.',
    category: 'culture',
    visualCues: ['Ochre walls', 'Carved wood window', 'Terraced hillsides', 'Copper water gagri', 'Prayer flags'],
    dialogueSuggestions: [
      'आँगनमा बिहानीको घाम कति रमाइलो छ!',
      'बुबाले गाग्रीमा सफा मूलको पानी ल्याउनुभयो।',
    ],
    sourceName: 'Workstation Himalayan Cultural Reference',
    sourceUrl: 'https://en.wikipedia.org/wiki/Culture_of_Nepal',
    liveVerified: false,
  },
  {
    id: 'res-danphe-wildlife',
    title: 'Danphe (Himalayan Monal) & Mountain Wildlife',
    summary:
      'The Himalayan Monal (Danphe) is the national bird of Nepal, famed for iridescent blue-green-copper crest feathers and alpine forest habitats above 2,400m. In children cartoons, Danphe serves cleanly as an observant sky guide alongside red foxes and gentle Himalayan bears.',
    category: 'character',
    visualCues: ['Iridescent blue-emerald plumage', 'Crested feathers', 'Pine forest branches', 'Morning mist'],
    dialogueSuggestions: [
      'हेर त, डाँफे चरीले सल्लेरी वनमा बाटो देखाइरहेकी छिन्!',
      'Every mountain bird has a song that welcomes the sunrise.',
    ],
    sourceName: 'Workstation Himalayan Fauna Reference',
    sourceUrl: 'https://en.wikipedia.org/wiki/Himalayan_monal',
    liveVerified: false,
  },
  {
    id: 'res-nepali-school-costume',
    title: 'Village School Uniforms, Topi & Storytelling Tone',
    summary:
      'Children in village classrooms commonly wear blue pinafores or crisp collared shirts, while teachers and elders often wear woven Dhaka topis or warm shawls. Bilingual cartoons resonate best when short, natural Nepali sentences pair with gentle English recaps.',
    category: 'storycraft',
    visualCues: ['Sky-blue pinafore', 'Green chalkboard', 'Crimson Dhaka topi', 'Wooden desk satchel'],
    dialogueSuggestions: [
      'मास्टर साहेब, आजको नयाँ पाठ के हो?',
      'Sharing questions helps the whole classroom shine together.',
    ],
    sourceName: 'Workstation Bilingual Pedagogy Notes',
    sourceUrl: 'https://en.wikipedia.org/wiki/Education_in_Nepal',
    liveVerified: false,
  },
  {
    id: 'res-fox-fables',
    title: 'Moral Fable Pacing & Fox/Animal Character Archetypes',
    summary:
      'Classic 20-second to 60-second animated moral tales follow four crisp beats: Setup (warm morning greeting), Curiosity Spark (lantern or clue found), Cooperative Effort (friends team up), and Gentle Resolution (kindness rewarded under lantern glow).',
    category: 'storycraft',
    visualCues: ['4-beat visual arc', 'Warm-to-twilight lighting progression', 'Reaction close-ups'],
    dialogueSuggestions: [
      'हामी एक्लै होइन, मिलेर काम गर्दा सधैं सजिलो हुन्छ।',
      'Look closely—every friend brings a different strength!',
    ],
    sourceName: 'Workstation 2D Animation Bible',
    sourceUrl: 'https://en.wikipedia.org/wiki/Fable',
    liveVerified: false,
  },
];

export async function researchStoryTopic(
  rawQuery: string,
  allowLiveNetwork: boolean
): Promise<ResearchDossier> {
  const query = rawQuery.trim() || 'Nepal Himalayan village culture wildlife';
  const tokens = query
    .toLowerCase()
    .split(/[^a-z0-9\u0900-\u097f]+/)
    .filter((t) => t.length >= 2);

  const localMatches = CURATED_RESEARCH_TOPICS.map((item) => {
    const hay = `${item.title} ${item.summary} ${item.visualCues.join(' ')}`.toLowerCase();
    const score = tokens.reduce((acc, t) => (hay.includes(t) ? acc + 1 : acc), 0);
    return { item, score };
  })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.item);

  const liveFindings: ResearchFinding[] = [];
  let liveSource = false;

  if (allowLiveNetwork && query.length >= 2) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const searchUrl = validateExternalUrl(
        `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
          query
        )}&srlimit=3&format=json&origin=*`,
        false
      );
      const res = await fetch(searchUrl.toString(), {
        headers: { 'User-Agent': 'Local-AI-Workstation-Hub/1.0' },
        signal: controller.signal,
      });
      if (res.ok) {
        const json = (await res.json()) as {
          query?: {
            search?: Array<{ pageid: number; title: string; snippet: string }>;
          };
        };
        const hits = json.query?.search || [];
        if (hits.length > 0) {
          liveSource = true;
          for (const h of hits) {
            const cleanSnippet = h.snippet.replace(/<[^>]+>/g, '').trim();
            const pageUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(h.title.replace(/\s+/g, '_'))}`;
            liveFindings.push({
              id: `wiki-${h.pageid}`,
              title: h.title,
              summary: cleanSnippet,
              category: 'encyclopedia',
              visualCues: ['Reference silhouettes', 'Authentic environmental colors', 'Period props'],
              dialogueSuggestions: [
                `Did you know about ${h.title}? Let's explore it together!`,
              ],
              sourceName: 'Wikipedia Live Research',
              sourceUrl: pageUrl,
              liveVerified: true,
            });
          }
        }
      }
    } catch {
      // Graceful fallback to offline research dossier
    } finally {
      clearTimeout(timer);
    }
  }

  const findings = [...liveFindings, ...(localMatches.length > 0 ? localMatches : CURATED_RESEARCH_TOPICS.slice(0, 2))];

  return {
    query,
    liveSource,
    findings,
    recommendedKeywords: Array.from(new Set([...tokens, 'nepali', 'himalayan', 'storybook', 'cultural-props'])).slice(0, 8),
    generatedAt: new Date().toISOString(),
  };
}

export function buildResearchQueryFromProject(project: StudioProject): string {
  const parts = [project.title, project.genre, ...(project.scenes || []).slice(0, 2).map((s) => s.location)];
  return parts.filter(Boolean).join(' ');
}
