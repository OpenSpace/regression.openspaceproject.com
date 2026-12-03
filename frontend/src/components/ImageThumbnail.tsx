import { Anchor, Badge } from '@mantine/core';

import { resultUrl } from '../api';
import { type TestKey } from '../types';

interface Props {
  type: string;
  test: TestKey;
  timestamp?: string | undefined;
  /// Increased whenever the images might have changed on the server
  revision?: number;
  stopPropagation?: boolean;
  width: number;
  /// The 1-based number of the image of the test run
  image?: number;
  /// A text that is shown in the corner of the image
  badge?: string;
}

export function ImageThumbnail({
  type,
  test,
  timestamp,
  revision = 0,
  stopPropagation = false,
  width,
  image = 1,
  badge
}: Props) {
  return (
    <Anchor
      href={resultUrl(type, test, timestamp, revision, image)}
      target={'_blank'}
      // The link is as wide as the image so that it follows the text alignment of its cell
      style={{ display: 'inline-block', verticalAlign: 'top', position: 'relative' }}
      onClick={stopPropagation ? (e: React.MouseEvent) => e.stopPropagation() : undefined}
      // Only the keys that activate the link are stopped, so that the global hotkeys keep
      // working while the link is focused, for example after opening it with a middle click
      onKeyDown={
        stopPropagation
          ? (e: React.KeyboardEvent) => {
              if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
            }
          : undefined
      }
    >
      <img
        src={resultUrl(`${type}-thumbnail`, test, timestamp, revision, image)}
        style={{ width, height: 'auto', display: 'block' }}
        loading={'lazy'}
        alt={`${type} image${image > 1 ? ` ${image}` : ''} of ${test.group}/${test.name} on ${test.hardware}`}
      />
      {badge && (
        <Badge size={'xs'} style={{ position: 'absolute', top: 4, left: 4 }}>
          {badge}
        </Badge>
      )}
    </Anchor>
  );
}
