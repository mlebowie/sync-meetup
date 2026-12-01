import { describe, expect, it } from 'vitest';
import { buildFeedbackRow, FEEDBACK_KINDS, FEEDBACK_MAX } from '@/components/FeedbackDialog';

describe('feedback row', () => {
  it('trims the message and keeps the page, browser and account', () => {
    expect(buildFeedbackRow('bug', '  The map is blank  ', '/calendar', 'iPhone Safari', 'abc')).toEqual({
      kind: 'bug', message: 'The map is blank', page: '/calendar', user_agent: 'iPhone Safari', user_id: 'abc',
    });
  });

  it('stays within the database limit of 2000 characters', () => {
    expect(buildFeedbackRow('idea', 'x'.repeat(2500), '/', '', null).message).toHaveLength(FEEDBACK_MAX);
  });

  it('only offers the kinds the database accepts', () => {
    expect(FEEDBACK_KINDS.map(k => k.value).sort()).toEqual(['bug', 'confusing', 'idea', 'love']);
  });
});
