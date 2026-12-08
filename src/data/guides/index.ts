import coreTopicsData from './topics-core.json';
import careTopicsData from './topics-care.json';
import supportTopicsData from './topics-support.json';
import mediaData from './media.json';
import sourcesData from './sources.json';
import english from '../../i18n/guides.en.json';
import { DEFAULT_LANGUAGE, localizeContent, type Language } from '../../i18n/locale';
import { searchGuideTopics } from '../../lib/guideSearch';
import { ageTimelineSections } from './timeline';
import type {
  GuideMediaItem,
  GuideSearchResult,
  GuideTopicContent,
  GuideTopicSummary,
} from '../../components/guide/types';
import type {
  GuideMediaReference,
  GuideSource,
  GuideTimelineEntry,
  GuideTopicAliases,
  RawGuideTopic,
} from './schema';

export const GUIDE_CHECKED_AT = '2026-08-26' as const;

export const guideSources = sourcesData as GuideSource[];
export const guideMediaCatalogue = mediaData as GuideMediaReference[];

function adaptMedia(media: GuideMediaReference, language: Language): GuideMediaItem {
  const isLocalImage = media.kind === 'image' && Boolean(media.assetRef);
  return {
    id: media.id,
    title: media.title,
    kind: isLocalImage ? 'image' : 'external-video',
    assetRef: isLocalImage ? media.assetRef : undefined,
    posterRef: media.posterRef,
    href: isLocalImage ? undefined : media.url,
    originUrl: media.originUrl,
    alt: media.alt,
    caption: language === 'en-GB' ? `${media.title}. ${media.note}` : `${media.title}。${media.note}`,
    credit: media.credit,
    licence: media.licence,
    licenceUrl: media.licenceUrl,
    sourceId: media.sourceId,
    width: media.width,
    height: media.height,
  };
}

const rawTopics = [
  ...(coreTopicsData as RawGuideTopic[]),
  ...(careTopicsData as RawGuideTopic[]),
  ...(supportTopicsData as RawGuideTopic[]),
];

function createGuideCatalogue(language: Language) {
  const isEnglish = language === 'en-GB';
  const sources = isEnglish ? localizeContent(guideSources, english) : guideSources;
  const media = isEnglish ? localizeContent(guideMediaCatalogue, english) : guideMediaCatalogue;
  const sourceById = new Map(sources.map((source) => [source.id, source]));
  const mediaById = new Map(media.map((item) => [item.id, item]));
  const topics: GuideTopicContent[] = rawTopics.map((rawTopic) => {
    const { mediaIds = [], ...topic } = isEnglish ? localizeContent(rawTopic, english) : rawTopic;
    const topicMedia = mediaIds
      .map((id) => mediaById.get(id))
      .filter((item): item is GuideMediaReference => Boolean(item))
      .map((item) => adaptMedia(item, language));
    const sourceIds = [...new Set([
      ...(topic.sourceIds || []),
      ...topic.blocks.flatMap((block) => block.sourceIds || []),
      ...topicMedia.flatMap((item) => item.sourceId ? [item.sourceId] : []),
    ])].filter((id) => sourceById.has(id));
    return { ...topic, sourceIds, media: topicMedia };
  });
  const topicSummaries: GuideTopicSummary[] = topics.map((topic) => ({
    id: topic.id,
    title: topic.title,
    shortTitle: topic.shortTitle || topic.title,
    summary: topic.summary,
    priority: topic.priority,
    ageRanges: topic.ageRanges,
  }));
  return { topics, topicSummaries, sourceById, topicById: new Map(topics.map((topic) => [topic.id, topic])) };
}

const chineseCatalogue = createGuideCatalogue(DEFAULT_LANGUAGE);
let englishCatalogue: ReturnType<typeof createGuideCatalogue> | undefined;

export function getGuideCatalogue(language: Language) {
  if (language === DEFAULT_LANGUAGE) return chineseCatalogue;
  englishCatalogue ??= createGuideCatalogue(language);
  return englishCatalogue;
}

export const guideTopicAliases = {
  checklists: 'timeline',
  'sources-and-version': 'using-and-recording',
} as const satisfies GuideTopicAliases;

export const legacyGuideTopicIds = [
  'emergency',
  'timeline',
  'feeding',
  'sleep',
  'first-aid',
  'symptoms',
  'safety',
  'caregiver-wellbeing',
  'checklists',
  'vaccinations',
  'local-help',
  'using-and-recording',
  'sources-and-version',
] as const;

export const requiredAgeTimelineIds = [
  'birth-2-hours',
  'day-1',
  'days-2-3',
  'days-3-7',
  'weeks-1-2',
  'weeks-3-4',
  'weeks-5-8',
  'months-2-3',
  'months-3-4',
  'months-4-5',
  'months-5-6',
] as const;

export { ageTimelineSections } from './timeline';

export function resolveGuideTopicId(id: string) {
  return guideTopicAliases[id as keyof typeof guideTopicAliases] || id;
}

export function getGuideTopic(id: string, language: Language = DEFAULT_LANGUAGE) {
  return getGuideCatalogue(language).topicById.get(resolveGuideTopicId(id));
}

export function loadGuideTopic(id: string): GuideTopicContent {
  const topic = getGuideTopic(id);
  if (!topic) throw new Error(`Unknown guide topic: ${id}`);
  return topic;
}

export function searchGuide(query: string, language: Language = DEFAULT_LANGUAGE): GuideSearchResult[] {
  return searchGuideTopics(getGuideCatalogue(language).topics, query);
}

export const guideData = {
  checkedAt: GUIDE_CHECKED_AT,
  topics: chineseCatalogue.topics,
  topicSummaries: chineseCatalogue.topicSummaries,
  timeline: ageTimelineSections,
  sources: guideSources,
  media: guideMediaCatalogue,
  aliases: guideTopicAliases,
};

export type {
  GuideMediaReference,
  GuideSource,
  GuideTimelineEntry,
  RawGuideTopic,
} from './schema';
