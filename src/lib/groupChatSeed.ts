import { Event } from '@/types/event';

// Keyed by the event categories (the onboarding interests); older labels kept for older events.
export const icebreakersByCategory: Record<string, string> = {
  Sports: 'What’s the last sport that left you sore but smiling?',
  'Health & wellness': 'Share one tiny ritual that resets your day.',
  'Professional development': 'What are you building or curious about right now?',
  'Tech & AI': 'What are you building or curious about right now?',
  'Social networking': 'What’s your go-to “new in town” conversation starter?',
  Dance: 'What song instantly gets you moving?',
  'Arts & culture': 'Drop a photo, lyric or quote that defines your week.',
  'Dining & cooking': 'What’s the best bite you’ve had in Porto so far?',
  'Outdoors activities': 'Sunrise or sunset, and where’s your favourite spot for it?',
  Wellness: 'Share one tiny ritual that resets your day.',
  Networking: 'What are you building or curious about right now?',
  Social: 'What’s your go-to “new in town” conversation starter?',
  Arts: 'Drop a photo, lyric or quote that defines your week.',
  'Food & Drinks': 'What’s the best bite you’ve had in Porto so far?',
  Outdoors: 'Sunrise or sunset, and where’s your favourite spot for it?',
};

export const getIcebreaker = (event: Event) =>
  icebreakersByCategory[event.category] || 'Introduce yourself in one sentence.';
