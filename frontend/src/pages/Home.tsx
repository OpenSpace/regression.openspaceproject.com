import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Anchor,
  Box,
  Button,
  Center,
  Group,
  Loader,
  Modal,
  PasswordInput,
  ScrollArea,
  SegmentedControl,
  Select,
  Stack,
  Table,
  Text,
  Title,
  Tooltip
} from '@mantine/core';
import { useHotkeys } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';

import { errorMessage, fetchConfig, fetchJson } from '../api';
import { CopyLinkButton } from '../components/CopyLinkButton';
import { SortableHeader } from '../components/SortableHeader';
import { TestGroupRows } from '../components/TestGroupRows';
import { TestHistory } from '../components/TestHistory';
import {
  type AppConfig,
  type ResultImage,
  type SortColumn,
  type SortDirection,
  type TestKey,
  type TestRecord
} from '../types';
import { groupRecords, sortGroups, testLink } from '../utils';

/**
 * The key under which the admin token is kept in the session storage, so that it survives
 * reloading the page but not closing the browser tab
 */
const AdminTokenKey = 'adminToken';

function readStoredToken(): string {
  try {
    return sessionStorage.getItem(AdminTokenKey) ?? '';
  } catch {
    return '';
  }
}

/**
 * The key under which the image type that is shown in the table is kept in the local
 * storage, so that it is remembered between visits
 */
const ImageTypeKey = 'imageType';

/**
 * The image types that can be shown in the table, in the order of their keyboard shortcuts
 */
const ImageTypes: { value: ResultImage; label: string }[] = [
  { value: 'candidate', label: 'Candidate' },
  { value: 'reference', label: 'Reference' },
  { value: 'difference', label: 'Difference' }
];

function readStoredImageType(): ResultImage {
  try {
    const stored = localStorage.getItem(ImageTypeKey);
    return ImageTypes.find((t) => t.value === stored)?.value ?? 'difference';
  } catch {
    return 'difference';
  }
}

/**
 * Loads the configuration and the test records that are shown on the page.
 */
function loadData(signal?: AbortSignal): Promise<[AppConfig, TestRecord[]]> {
  return Promise.all([
    fetchConfig(signal),
    fetchJson<TestRecord[]>('/api/test-records', signal)
  ]);
}

function sameTest(a: TestKey, b: TestKey): boolean {
  return (
    a.application === b.application &&
    a.group === b.group &&
    a.name === b.name &&
    a.hardware === b.hardware
  );
}

/**
 * The state of the page that is stored in the URL. A link to a single test uses the
 * `application`, `group`, `name`, and `hardware` parameters; the filters use `app`,
 * `groupFilter`, `nameFilter`, and `hardwareFilter`.
 */
interface UrlState {
  test: TestKey | null;
  application: string | null;
  groupFilter: string | null;
  nameFilter: string | null;
  hardwareFilter: string | null;
}

/**
 * The selected value of each filter column, `null` if the column is not filtered
 */
type Filters = Record<keyof TestKey, string | null>;

function matchesFilters(
  record: TestRecord,
  filters: Filters,
  ignore?: keyof TestKey
): boolean {
  return (Object.keys(filters) as (keyof TestKey)[]).every(
    (key) => key === ignore || !filters[key] || record[key] === filters[key]
  );
}

/**
 * Returns the sorted unique values of the `key` column among the records that match the
 * other filters, always including the currently selected value so that it stays visible
 * even if no record has it anymore.
 */
function filterOptions(
  records: TestRecord[],
  filters: Filters,
  key: keyof TestKey
): string[] {
  const values = new Set(
    records.filter((r) => matchesFilters(r, filters, key)).map((r) => r[key])
  );
  const selected = filters[key];
  if (selected) values.add(selected);
  return [...values].sort((a, b) => a.localeCompare(b));
}

function readUrlState(params: URLSearchParams): UrlState {
  const application = params.get('application');
  const group = params.get('group');
  const name = params.get('name');
  const hardware = params.get('hardware');
  const test =
    application && group && name && hardware
      ? { application, group, name, hardware }
      : null;

  return {
    test: test,
    // Older links used the `application` and `hardware` parameters as filters
    application: params.get('app') ?? (test ? null : application),
    groupFilter: params.get('groupFilter') || null,
    nameFilter: params.get('nameFilter') || null,
    hardwareFilter: params.get('hardwareFilter') || (test ? null : hardware)
  };
}

export default function Home() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [initialUrl] = useState(() => readUrlState(searchParams));

  const [records, setRecords] = useState<TestRecord[]>([]);
  const [config, setConfig] = useState<AppConfig>({
    preferredHardware: [],
    applications: [],
    rerunTargets: []
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  const [applicationFilter, setApplicationFilter] = useState<string | null>(null);
  const [adminToken, setAdminToken] = useState(readStoredToken);
  const [selectedRecord, setSelectedRecord] = useState<TestRecord | null>(null);
  const [sortCol, setSortCol] = useState<SortColumn>('pixelError');
  const [sortDir, setSortDir] = useState<SortDirection>('desc');
  const [groupFilter, setGroupFilter] = useState<string | null>(initialUrl.groupFilter);
  const [nameFilter, setNameFilter] = useState<string | null>(initialUrl.nameFilter);
  const [hardwareFilter, setHardwareFilter] = useState<string | null>(
    initialUrl.hardwareFilter
  );
  const [imageType, setImageType] = useState<ResultImage>(readStoredImageType);

  // The number keys select the image type; the hotkeys are ignored while typing in inputs.
  // A focused table row or link in the table is blurred as the key press would otherwise
  // make the browser show its focus ring
  useHotkeys(
    ImageTypes.map((t, i) => [
      String(i + 1),
      () => {
        const active = document.activeElement;
        if (active instanceof HTMLElement && active.closest('tr')) {
          active.blur();
        }
        setImageType(t.value);
      }
    ])
  );

  // Shows the loaded configuration and test records and applies the state from the URL
  const showData = useCallback(
    ([cfg, data]: [AppConfig, TestRecord[]]) => {
      setConfig(cfg);
      setRecords(data);

      const { application } = initialUrl;
      const known = cfg.applications.some((app) => app.name === application);
      setApplicationFilter(application && known ? application : null);

      const { test } = initialUrl;
      if (test) {
        const found = data.find((r) => sameTest(r, test));
        if (found) {
          setSelectedRecord(found);
        } else {
          notifications.show({
            color: 'yellow',
            title: 'Test not found',
            message: `${test.application} / ${test.group} / ${test.name} on ${test.hardware}`
          });
        }
      }
      setLoading(false);
    },
    [initialUrl]
  );

  function showLoadError(err: unknown) {
    console.error('Failed to load data:', err);
    setLoadError(err instanceof Error ? err.message : String(err));
    setLoading(false);
  }

  useEffect(() => {
    const controller = new AbortController();
    loadData(controller.signal)
      .then(showData)
      .catch((err: unknown) => {
        if (!controller.signal.aborted) showLoadError(err);
      });
    return () => controller.abort();
  }, [showData]);

  // Keep the filters and the opened test in the URL so that the page can be shared
  useEffect(() => {
    if (loading) return;

    const params = new URLSearchParams();
    if (applicationFilter) params.set('app', applicationFilter);
    if (groupFilter) params.set('groupFilter', groupFilter);
    if (nameFilter) params.set('nameFilter', nameFilter);
    if (hardwareFilter) params.set('hardwareFilter', hardwareFilter);
    if (selectedRecord) {
      params.set('application', selectedRecord.application);
      params.set('group', selectedRecord.group);
      params.set('name', selectedRecord.name);
      params.set('hardware', selectedRecord.hardware);
    }

    if (params.toString() !== searchParams.toString()) {
      setSearchParams(params, { replace: true });
    }
  }, [
    loading,
    applicationFilter,
    groupFilter,
    nameFilter,
    hardwareFilter,
    selectedRecord,
    searchParams,
    setSearchParams
  ]);

  useEffect(() => {
    try {
      if (adminToken) {
        sessionStorage.setItem(AdminTokenKey, adminToken);
      } else {
        sessionStorage.removeItem(AdminTokenKey);
      }
    } catch {
      // The session storage is not available, the token is only kept in memory
    }
  }, [adminToken]);

  useEffect(() => {
    try {
      localStorage.setItem(ImageTypeKey, imageType);
    } catch {
      // The local storage is not available, the image type is only kept in memory
    }
  }, [imageType]);

  const repositories = useMemo(
    () => new Map(config.applications.map((app) => [app.name, app.repository])),
    [config]
  );

  function handleSort(column: SortColumn) {
    setSortDir((prev) =>
      column === sortCol ? (prev === 'asc' ? 'desc' : 'asc') : 'asc'
    );
    setSortCol(column);
  }

  async function refreshRecords() {
    const data = await fetchJson<TestRecord[]>('/api/test-records');
    setRecords(data);
    setSelectedRecord((prev) =>
      prev ? (data.find((r) => sameTest(r, prev)) ?? null) : null
    );
    setRevision((r) => r + 1);
  }

  async function updateReference(record: TestRecord): Promise<boolean> {
    const test = `${record.application} / ${record.group} / ${record.name} on ${record.hardware}`;
    let response: Response;
    try {
      response = await fetch('/api/update-reference', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`
        },
        body: JSON.stringify({
          application: record.application,
          group: record.group,
          name: record.name,
          hardware: record.hardware
        })
      });
    } catch (err: unknown) {
      console.error('Failed to update reference:', err);
      notifications.show({
        color: 'red',
        title: 'Could not update the reference image',
        message: 'The server could not be reached. Check your connection and try again.'
      });
      return false;
    }

    if (!response.ok) {
      notifications.show({
        color: 'red',
        title: 'Could not update the reference image',
        message:
          response.status === 401
            ? 'The admin token is not correct. Check the token in the header and try again.'
            : await errorMessage(response)
      });
      return false;
    }

    notifications.show({
      color: 'green',
      title: 'Reference image updated',
      message: `The latest candidate is now the reference image of ${test}`
    });
    try {
      await refreshRecords();
    } catch (err: unknown) {
      console.error('Failed to reload the test records:', err);
    }
    return true;
  }

  async function rerunTest(record: TestRecord, commit: string | null): Promise<boolean> {
    const test = `${record.application} / ${record.group} / ${record.name} on ${record.hardware}`;
    let response: Response;
    try {
      response = await fetch('/api/rerun-test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`
        },
        body: JSON.stringify({
          application: record.application,
          group: record.group,
          name: record.name,
          hardware: record.hardware,
          ...(commit ? { commit: commit } : {})
        })
      });
    } catch (err: unknown) {
      console.error('Failed to rerun the test:', err);
      notifications.show({
        color: 'red',
        title: 'Could not rerun the test',
        message: 'The server could not be reached. Check your connection and try again.'
      });
      return false;
    }

    if (!response.ok) {
      notifications.show({
        color: 'red',
        title: 'Could not rerun the test',
        message:
          response.status === 401
            ? 'The admin token is not correct. Check the token in the header and try again.'
            : await errorMessage(response)
      });
      return false;
    }

    notifications.show({
      color: 'green',
      title: 'Test rerun started',
      message:
        `Jenkins builds ${commit ? `commit ${commit.substring(0, 8)}` : 'the latest commit'} ` +
        `and reruns ${test}. The result appears in the history once it has finished.`
    });
    return true;
  }

  const filters = useMemo<Filters>(
    () => ({
      application: applicationFilter,
      group: groupFilter,
      name: nameFilter,
      hardware: hardwareFilter
    }),
    [applicationFilter, groupFilter, nameFilter, hardwareFilter]
  );

  const visibleGroups = useMemo(() => {
    const filtered = records.filter((r) => matchesFilters(r, filters));
    return sortGroups(groupRecords(filtered), sortCol, sortDir);
  }, [records, sortCol, sortDir, filters]);

  // The options of each filter are the values that exist given the other filters
  const groupOptions = useMemo(
    () => filterOptions(records, filters, 'group'),
    [records, filters]
  );
  const nameOptions = useMemo(
    () => filterOptions(records, filters, 'name'),
    [records, filters]
  );
  const hardwareOptions = useMemo(
    () => filterOptions(records, filters, 'hardware'),
    [records, filters]
  );
  const applicationOptions = useMemo(
    () => config.applications.map((app) => app.name),
    [config]
  );

  function filterSelect(
    value: string | null,
    setValue: (value: string | null) => void,
    options: string[],
    label: string
  ) {
    return (
      <Select
        placeholder={'All'}
        aria-label={label}
        data={options}
        value={value}
        onChange={setValue}
        searchable
        clearable
        nothingFoundMessage={'No matches'}
        maxDropdownHeight={400}
        comboboxProps={{ width: 'max-content', position: 'bottom-start' }}
      />
    );
  }

  return (
    <Box style={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
      {/* Header: the three columns keep the title centered regardless of the side items */}
      <Box
        px={'md'}
        py={'xs'}
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr auto 1fr',
          alignItems: 'center',
          backgroundColor: 'var(--mantine-color-dark-8)',
          borderBottom: '1px solid var(--mantine-color-dark-4)'
        }}
      >
        <Anchor
          component={Link}
          to={'/compare'}
          size={'sm'}
          style={{ justifySelf: 'start' }}
        >
          Hardware Compare
        </Anchor>
        <Title
          order={2}
          style={{ fontVariant: 'small-caps', fontFamily: 'Roboto, sans-serif' }}
        >
          <Link to={'/'} style={{ textDecoration: 'none', color: 'inherit' }}>
            OpenSpace Image Testing
          </Link>
        </Title>
        <Group gap={'xs'} style={{ justifySelf: 'end' }}>
          <Text fw={600} component={'label'} htmlFor={'admin-token'}>
            Admin:
          </Text>
          <PasswordInput
            id={'admin-token'}
            size={'xs'}
            w={180}
            value={adminToken}
            onChange={(e) => setAdminToken(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.currentTarget.blur();
              }
            }}
          />
        </Group>
      </Box>

      {/* Test records table */}
      {/* The table fills the remaining height below the header */}
      <ScrollArea offsetScrollbars style={{ flex: 1, minHeight: 0 }}>
        {loading && (
          <Center p={'xl'}>
            <Loader />
          </Center>
        )}
        {!loading && loadError != null && (
          <Center p={'xl'}>
            <Alert color={'red'} title={'Failed to load the test results'} maw={600}>
              <Text mb={'sm'}>{loadError}</Text>
              <Button
                variant={'default'}
                onClick={() => {
                  setLoading(true);
                  setLoadError(null);
                  loadData().then(showData).catch(showLoadError);
                }}
              >
                Try again
              </Button>
            </Alert>
          </Center>
        )}
        {!loading && loadError == null && (
          <Table
            horizontalSpacing={'xs'}
            verticalSpacing={4}
            withTableBorder
            withColumnBorders
            stickyHeader
            style={{ minWidth: '1200px' }}
          >
            <Table.Thead>
              <Table.Tr>
                <SortableHeader
                  sortKey={'pixelError'}
                  label={'Error'}
                  onSort={handleSort}
                  activeColumn={sortCol}
                  direction={sortDir}
                  w={75}
                />
                <SortableHeader
                  sortKey={'application'}
                  label={'Application'}
                  onSort={handleSort}
                  activeColumn={sortCol}
                  direction={sortDir}
                  w={150}
                  filter={filterSelect(
                    applicationFilter,
                    setApplicationFilter,
                    applicationOptions,
                    'Application filter'
                  )}
                />
                <SortableHeader
                  sortKey={'group'}
                  label={'Group'}
                  onSort={handleSort}
                  activeColumn={sortCol}
                  direction={sortDir}
                  w={160}
                  filter={filterSelect(
                    groupFilter,
                    setGroupFilter,
                    groupOptions,
                    'Group filter'
                  )}
                />
                <SortableHeader
                  sortKey={'name'}
                  label={'Name'}
                  onSort={handleSort}
                  activeColumn={sortCol}
                  direction={sortDir}
                  w={160}
                  filter={filterSelect(
                    nameFilter,
                    setNameFilter,
                    nameOptions,
                    'Name filter'
                  )}
                />
                <Table.Th>
                  <Stack gap={0}>
                    <Text inherit style={{ whiteSpace: 'nowrap' }}>
                      Hardware
                    </Text>
                    {filterSelect(
                      hardwareFilter,
                      setHardwareFilter,
                      hardwareOptions,
                      'Hardware filter'
                    )}
                  </Stack>
                </Table.Th>
                <Table.Th>Error</Table.Th>
                <SortableHeader
                  sortKey={'timing'}
                  label={'Timing'}
                  onSort={handleSort}
                  activeColumn={sortCol}
                  direction={sortDir}
                />
                <SortableHeader
                  sortKey={'commitHash'}
                  label={'Commit'}
                  onSort={handleSort}
                  activeColumn={sortCol}
                  direction={sortDir}
                />
                <SortableHeader
                  sortKey={'timeStamp'}
                  label={'Timestamp'}
                  onSort={handleSort}
                  activeColumn={sortCol}
                  direction={sortDir}
                />
                <Table.Th>
                  <Stack gap={0}>
                    <Text inherit style={{ whiteSpace: 'nowrap' }}>
                      Image
                    </Text>
                    <Tooltip label={'Press 1, 2, or 3 to switch the image'} withArrow>
                      <SegmentedControl
                        size={'xs'}
                        fullWidth
                        aria-label={'Shown image'}
                        data={ImageTypes}
                        value={imageType}
                        onChange={(value) =>
                          setImageType(
                            ImageTypes.find((t) => t.value === value)?.value ??
                              'difference'
                          )
                        }
                      />
                    </Tooltip>
                  </Stack>
                </Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {visibleGroups.map((group, i) => (
                <TestGroupRows
                  key={`${group.application}/${group.group}/${group.name}`}
                  group={group}
                  onOpen={setSelectedRecord}
                  repository={repositories.get(group.application) ?? null}
                  revision={revision}
                  imageType={imageType}
                  shaded={i % 2 === 1}
                />
              ))}
            </Table.Tbody>
          </Table>
        )}
        {!loading && loadError == null && visibleGroups.length === 0 && (
          <Center p={'xl'}>
            <Text c={'dimmed'}>No tests match the current filters</Text>
          </Center>
        )}
      </ScrollArea>

      <Modal
        opened={selectedRecord !== null}
        onClose={() => setSelectedRecord(null)}
        title={
          selectedRecord ? (
            <Group gap={'xs'} align={'center'}>
              <Text>{`${selectedRecord.application} / ${selectedRecord.group} / ${selectedRecord.name} — ${selectedRecord.hardware}`}</Text>
              <CopyLinkButton
                link={() => testLink(selectedRecord)}
                label={'Copy link to this test'}
                size={'sm'}
              />
            </Group>
          ) : (
            ''
          )
        }
        size={'auto'}
        scrollAreaComponent={ScrollArea.Autosize}
      >
        {selectedRecord && (
          <TestHistory
            record={selectedRecord}
            repository={repositories.get(selectedRecord.application) ?? null}
            revision={revision}
            canUpdateReference={adminToken.trim() !== ''}
            onUpdateReference={updateReference}
            canRerun={config.rerunTargets.some(
              (t) =>
                t.application === selectedRecord.application &&
                t.hardware === selectedRecord.hardware
            )}
            onRerun={rerunTest}
          />
        )}
      </Modal>
    </Box>
  );
}
