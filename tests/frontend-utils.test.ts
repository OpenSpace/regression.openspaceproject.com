import { describe, expect, it } from 'vitest';

import { compareUrl, resultUrl } from '../frontend/src/api';
import { TestData, TestRecord } from '../frontend/src/types';
import {
  classifyValues,
  githubIssueUrl,
  groupRecords,
  imageCount,
  imageError,
  sortGroups,
  Trend,
  worstImage
} from '../frontend/src/utils';

function record(
  name: string,
  pixelError: number,
  timeStamp: string,
  hardware = 'hw'
): TestRecord {
  const data: TestData = {
    pixelError,
    timing: 1,
    commitHash: 'abc',
    timeStamp,
    nErrors: 0
  };
  return { application: 'openspace', group: 'group', name, hardware, data: [data] };
}

describe('groupRecords', () => {
  it('groups the hardware of the same test and sorts them by hardware', () => {
    const groups = groupRecords([
      record('b', 0.1, '2026-01-01T00:00:00Z', 'windows'),
      record('a', 0.2, '2026-01-01T00:00:00Z', 'linux'),
      record('b', 0.3, '2026-01-01T00:00:00Z', 'linux')
    ]);
    expect(groups.map((g) => g.name)).toEqual(['b', 'a']);
    expect(groups[0]!.records.map((r) => r.hardware)).toEqual(['linux', 'windows']);
    expect(groups[1]!.records.map((r) => r.hardware)).toEqual(['linux']);
  });

  it('keeps tests of different applications apart', () => {
    const other = { ...record('a', 0.1, '2026-01-01T00:00:00Z'), application: 'other' };
    expect(groupRecords([record('a', 0.1, '2026-01-01T00:00:00Z'), other])).toHaveLength(
      2
    );
  });
});

describe('sortGroups', () => {
  const groups = groupRecords([
    record('b', 0.5, '2026-01-02T00:00:00Z'),
    record('a', 0.1, '2026-01-03T00:00:00Z', 'linux'),
    record('a', 0.7, '2026-01-01T00:00:00Z', 'windows'),
    record('c', 0.5, '2026-01-01T00:00:00Z'),
    record('d', 0.2, '2026-01-04T00:00:00Z')
  ]);

  it('sorts strings alphabetically in both directions', () => {
    expect(sortGroups(groups, 'name', 'asc').map((g) => g.name)).toEqual([
      'a',
      'b',
      'c',
      'd'
    ]);
    expect(sortGroups(groups, 'name', 'desc').map((g) => g.name)).toEqual([
      'd',
      'c',
      'b',
      'a'
    ]);
  });

  it('sorts by the largest pixel error and keeps equal values in their original order', () => {
    expect(sortGroups(groups, 'pixelError', 'asc').map((g) => g.name)).toEqual([
      'd',
      'b',
      'c',
      'a'
    ]);
  });

  it('sorts by the most recent timestamp', () => {
    expect(sortGroups(groups, 'timeStamp', 'asc').map((g) => g.name)).toEqual([
      'c',
      'b',
      'a',
      'd'
    ]);
  });

  it('does not change the input', () => {
    const copy = [...groups];
    sortGroups(groups, 'name');
    expect(groups).toEqual(copy);
  });
});

describe('multiple images', () => {
  const test = { application: 'app', group: 'g', name: 'n', hardware: 'hw' };
  const single = record('a', 0.5, '2026-01-01T00:00:00Z').data[0]!;

  it('only adds the number of the image to the URLs of later images', () => {
    expect(resultUrl('candidate', test)).toBe('/api/result/candidate/app/g/n/hw');
    expect(resultUrl('candidate', test, undefined, 0, 1)).toBe(
      '/api/result/candidate/app/g/n/hw'
    );
    expect(resultUrl('candidate', test, undefined, 0, 2)).toBe(
      '/api/result/candidate-2/app/g/n/hw'
    );
    expect(resultUrl('difference-thumbnail', test, 'time', 3, 2)).toBe(
      '/api/result/difference-2-thumbnail/app/g/n/hw/time?revision=3'
    );
    expect(compareUrl('reference', 'app', 'g', 'n', 'a', 'b')).toBe(
      '/api/compare/reference/app/g/n/a/b'
    );
    expect(compareUrl('reference', 'app', 'g', 'n', 'a', 'b', 2)).toBe(
      '/api/compare/reference-2/app/g/n/a/b'
    );
  });

  it('handles test runs without per-image values', () => {
    expect(imageCount(single)).toBe(1);
    expect(imageError(single, 1)).toBe(0.5);
    expect(worstImage(single)).toBe(1);
  });

  it('finds the image with the largest error and prefers lower numbers', () => {
    const data = (...errors: number[]) => ({
      ...single,
      images: errors.map((pixelError) => ({ pixelError }))
    });
    expect(imageCount(data(0, 0.1))).toBe(2);
    expect(imageError(data(0, 0.1), 2)).toBe(0.1);
    expect(worstImage(data(0, 0.1))).toBe(2);
    expect(worstImage(data(0.1, 0))).toBe(1);
    expect(worstImage(data(0.1, 0.1))).toBe(1);
    expect(worstImage(data(0, 0))).toBe(1);
  });
});

describe('classifyValues', () => {
  it('classifies the trend of the values', () => {
    expect(classifyValues([])).toBe(Trend.Stable);
    expect(classifyValues([0.1])).toBe(Trend.Stable);
    expect(classifyValues([0.1, 0.1, 0.1])).toBe(Trend.Stable);
    expect(classifyValues([0.3, 0.2, 0.1])).toBe(Trend.Improved);
    expect(classifyValues([0.1, 0.2, 0.2])).toBe(Trend.Worsened);
    expect(classifyValues([0.1, 0.3, 0.2])).toBe(Trend.Erratic);
  });

  it('ignores floating point noise', () => {
    expect(classifyValues([0.1, 0.1 + 1e-9, 0.1 - 1e-9])).toBe(Trend.Stable);
  });
});

describe('githubIssueUrl', () => {
  const repository = 'https://github.com/openspace/openspace';
  const rec = record('a', 0.1, '2026-01-03T00:00:00Z');
  const data = rec.data[0]!;

  it('prefills the title, body, labels and type', () => {
    const previous = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      location: { origin: 'https://regression.example.com' }
    };
    try {
      const url = new URL(githubIssueUrl(rec, data, repository)!);
      expect(`${url.origin}${url.pathname}`).toBe(`${repository}/issues/new`);
      expect(url.searchParams.get('title')).toBe('Failing image test: hw/group/a');
      expect(url.searchParams.get('labels')).toBe(
        'Component: Rendering,Feature: Testing'
      );
      expect(url.searchParams.get('type')).toBe('Bug');
      expect(url.searchParams.get('body')).toContain('**Test:** openspace / group / a');
    } finally {
      (globalThis as { window?: unknown }).window = previous;
    }
  });

  it('returns null if the repository is unknown', () => {
    expect(githubIssueUrl(rec, data, null)).toBeNull();
  });
});
