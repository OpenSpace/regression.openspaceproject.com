import { useEffect, useRef, useState } from 'react';
import { Anchor, Box, Table, Text, Tooltip } from '@mantine/core';

import {
  type ResultImage,
  type TestData,
  type TestGroup,
  type TestRecord
} from '../types';
import {
  classifyValues,
  commitUrl,
  imageCount,
  imageError,
  latestRun,
  pixelErrorDisplay,
  timingDisplay,
  Trend,
  worstImage
} from '../utils';

import { ImageThumbnail } from './ImageThumbnail';
import { PixelDiffNumber } from './PixelDiffNumber';

interface Props {
  group: TestGroup;
  /// The repository that the commit hashes of the application of the group refer to
  repository: string | null;
  /// Increased whenever the images might have changed on the server
  revision: number;
  /// The image of the latest test run that is shown for each hardware
  imageType: ResultImage;
  /// Whether the rows have a background to set them apart from the neighboring groups
  shaded: boolean;
  onOpen: (record: TestRecord) => void;
}

/**
 * The number of most recent test runs that are used to determine the trends
 */
const TrendLength = 5;

const ImageWidth = 400;

/**
 * The time in milliseconds that the mouse has to rest on an image before it switches to
 * the alternative image
 */
const HoverDelay = 250;

/**
 * Returns the color, text, and tooltip describing the pixel error of the last test runs.
 */
function errorTrend(data: TestData[]): [string, string, string] {
  const runs = `the last ${data.length} test runs`;
  switch (classifyValues(data.map((d) => d.pixelError))) {
    case Trend.Improved:
      return ['green', '↓ Improved', `Pixel error of ${runs} has improved`];
    case Trend.Worsened:
      return ['red', '↑ Worsened', `Pixel error of ${runs} has gotten worse`];
    case Trend.Erratic:
      return ['yellow', '~ Erratic', `Pixel error of ${runs} is going up and down`];
    case Trend.Stable:
    default:
      return ['dimmed', '● Stable', `Pixel error of ${runs} is unchanged`];
  }
}

/**
 * Returns the color, text, and tooltip describing the number of log errors of the last
 * test runs.
 */
function logTrend(data: TestData[]): [string, string, string] {
  const latest = data[data.length - 1]?.nErrors ?? 0;
  if (latest === 0) {
    return ['dimmed', 'No errors', 'No errors in the log of the latest test run'];
  }

  const errors = latest === 1 ? '1 error' : `${latest} errors`;
  const runs = `the last ${data.length} test runs`;
  switch (classifyValues(data.map((d) => d.nErrors))) {
    case Trend.Improved:
      return ['yellow', `↓ ${errors}`, `The number of log errors decreased over ${runs}`];
    case Trend.Worsened:
      return ['red', `↑ ${errors}`, `The number of log errors increased over ${runs}`];
    case Trend.Erratic:
      return ['red', `~ ${errors}`, `The number of log errors changed over ${runs}`];
    case Trend.Stable:
    default:
      return [
        'orange',
        `● ${errors}`,
        `The number of log errors is unchanged over ${runs}`
      ];
  }
}

/**
 * The cell with the pixel error of the latest run of a test on one hardware, together
 * with the trends of the pixel error and of the number of log errors.
 */
function ErrorCell({ record, latest }: { record: TestRecord; latest: TestData }) {
  const lastValues = record.data.slice(-TrendLength);
  const [diffColor, diffText, diffTooltip] = errorTrend(lastValues);
  const [nErrorsColor, nErrorsText, nErrorsTooltip] = logTrend(lastValues);

  const nImages = imageCount(latest);
  const errors = Array.from({ length: nImages }, (_, i) => (
    <div key={i}>
      Image {i + 1}: {pixelErrorDisplay(imageError(latest, i + 1))}
    </div>
  ));

  return (
    <Table.Td style={{ width: 75, maxWidth: 75, whiteSpace: 'nowrap' }}>
      {nImages > 1 ? (
        <Tooltip label={errors} withArrow>
          <Box w={'fit-content'} mx={'auto'}>
            <PixelDiffNumber value={latest.pixelError} />
          </Box>
        </Tooltip>
      ) : (
        <PixelDiffNumber value={latest.pixelError} />
      )}
      <Tooltip label={diffTooltip} withArrow>
        <Text size={'xs'} c={diffColor}>
          {diffText}
        </Text>
      </Tooltip>
      <Tooltip label={nErrorsTooltip} withArrow>
        <Text size={'xs'} c={nErrorsColor}>
          {nErrorsText}
        </Text>
      </Tooltip>
    </Table.Td>
  );
}

/**
 * A cell with the values that are shared by all hardware of a group. It spans all rows of
 * the group and, as it does not belong to a single hardware, does not open a history and
 * is not highlighted together with the hardware of the first row.
 */
function SharedCell({
  span,
  width,
  shaded,
  onHover,
  children
}: {
  span: number;
  width: number;
  shaded: boolean;
  onHover: () => void;
  children: React.ReactNode;
}) {
  return (
    <Table.Td
      rowSpan={span}
      style={{
        width: width,
        maxWidth: width,
        wordBreak: 'break-word',
        verticalAlign: 'middle',
        cursor: 'default',
        // The cell has its own background and text color so that the highlight of the row
        // it belongs to does not show through
        backgroundColor: shaded
          ? 'var(--table-striped-color)'
          : 'var(--mantine-color-body)',
        color: 'var(--mantine-color-text)'
      }}
      onClick={(e: React.MouseEvent) => e.stopPropagation()}
      onMouseOver={(e: React.MouseEvent) => {
        e.stopPropagation();
        onHover();
      }}
    >
      {children}
    </Table.Td>
  );
}

/**
 * A thumbnail that, after the mouse cursor rested on it for a moment, switches from the
 * candidate or reference image to the difference image, or from the difference image to
 * the candidate image.
 */
function HoverThumbnail(props: React.ComponentProps<typeof ImageThumbnail>) {
  const [swapped, setSwapped] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const hoverType = props.type === 'difference' ? 'candidate' : 'difference';
  return (
    <Box
      style={{ display: 'inline-block', verticalAlign: 'top' }}
      onMouseEnter={() => {
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setSwapped(true), HoverDelay);
      }}
      onMouseLeave={() => {
        window.clearTimeout(timer.current);
        setSwapped(false);
      }}
    >
      <ImageThumbnail {...props} type={swapped ? hoverType : props.type} />
    </Box>
  );
}

/**
 * Shows the results of one test on all hardware. The values that are shared by all
 * hardware span the rows of the group, followed by one row per hardware with its
 * individual results. Clicking on the row of a hardware opens its history and the row of
 * the hardware under the mouse cursor is highlighted.
 */
export function TestGroupRows({
  group,
  repository,
  revision,
  imageType,
  shaded,
  onOpen
}: Props) {
  const [hovered, setHovered] = useState<string | null>(null);

  const runs = group.records.flatMap((record) => {
    const latest = latestRun(record);
    return latest ? [{ record, latest }] : [];
  });
  if (runs.length === 0) return null;

  const maxError = Math.max(...runs.map((r) => r.latest.pixelError));
  const shared = { span: runs.length, shaded: shaded, onHover: () => setHovered(null) };

  return runs.map(({ record, latest }, i) => {
    const label = `${record.application} / ${record.group} / ${record.name} on ${record.hardware}`;
    const commit = commitUrl(repository, latest.commitHash);

    // Tests with multiple images only show the image that needs the most attention
    const nImages = imageCount(latest);
    const shownImage = worstImage(latest);

    return (
      <Table.Tr
        key={record.hardware}
        style={{
          cursor: 'pointer',
          textAlign: 'center',
          transition: 'background-color 150ms ease, color 150ms ease',
          ...(hovered === record.hardware
            ? {
                backgroundColor: 'var(--table-hover-color)',
                color: 'var(--mantine-color-gray-2)'
              }
            : shaded
              ? { backgroundColor: 'var(--table-striped-color)' }
              : {}),
          ...(i === 0 ? { borderTop: '2px solid var(--table-border-color)' } : {})
        }}
        tabIndex={0}
        aria-label={`Show the history of ${label}`}
        // The shared cells of the first row stop the event, so that hovering over them does
        // not highlight the first hardware
        onMouseOver={() => setHovered(record.hardware)}
        onMouseLeave={() => setHovered(null)}
        onClick={() => onOpen(record)}
        onKeyDown={(e: React.KeyboardEvent) => {
          if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onOpen(record);
          }
        }}
      >
        {i === 0 && (
          <>
            <SharedCell {...shared} width={75}>
              <PixelDiffNumber value={maxError} />
            </SharedCell>
            <SharedCell {...shared} width={100}>
              {group.application}
            </SharedCell>
            <SharedCell {...shared} width={200}>
              {group.group}
            </SharedCell>
            <SharedCell {...shared} width={200}>
              {group.name}
            </SharedCell>
          </>
        )}
        <Table.Td style={{ width: 100, maxWidth: 100, wordBreak: 'break-word' }}>
          {record.hardware}
        </Table.Td>
        <ErrorCell record={record} latest={latest} />
        <Table.Td style={{ width: 100, maxWidth: 100, wordBreak: 'break-word' }}>
          {timingDisplay(latest.timing)}
        </Table.Td>
        <Table.Td style={{ width: 100, maxWidth: 100, wordBreak: 'break-word' }}>
          {commit ? (
            <Anchor
              href={commit}
              target={'_blank'}
              rel={'noopener noreferrer'}
              onClick={(e: React.MouseEvent) => e.stopPropagation()}
              onKeyDown={(e: React.KeyboardEvent) => {
                if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
              }}
            >
              {latest.commitHash.substring(0, 8)}
            </Anchor>
          ) : (
            <Text>{latest.commitHash.substring(0, 8)}</Text>
          )}
        </Table.Td>
        <Table.Td style={{ width: 130, maxWidth: 130, wordBreak: 'break-word' }}>
          <Text>
            {new Date(latest.timeStamp).toISOString().split('T')[0]}
            <br />
            {new Date(latest.timeStamp).toISOString().split('T')[1]?.replace('Z', '')}
          </Text>
        </Table.Td>
        <Table.Td style={{ width: ImageWidth }}>
          <HoverThumbnail
            type={imageType}
            test={record}
            timestamp={latest.timeStamp}
            revision={revision}
            stopPropagation
            width={ImageWidth}
            image={shownImage}
            {...(nImages > 1 ? { badge: `${shownImage}/${nImages}` } : {})}
          />
        </Table.Td>
      </Table.Tr>
    );
  });
}
