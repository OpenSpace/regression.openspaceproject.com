export interface TestData {
  /// The largest pixel error of all images of the test run
  pixelError: number;
  /// The pixel errors of each image. This only exists for runs with more than one image
  images?: { pixelError: number }[];
  timing: number;
  commitHash: string;
  timeStamp: string;
  nErrors: number;
}

/// The values that identify a single test
export interface TestKey {
  application: string;
  group: string;
  name: string;
  hardware: string;
}

export interface TestRecord extends TestKey {
  /// The test runs sorted by timestamp. `/api/test-records` only returns the most recent
  /// runs of each test; the full history is available from `/api/test-history`
  data: TestData[];
}

/// The results of the same test on all hardware that has run it
export interface TestGroup {
  application: string;
  group: string;
  name: string;
  /// The records of the test, one per hardware, sorted by hardware
  records: TestRecord[];
}

/// An application that submits tests to the server
export interface Application {
  name: string;
  /// The URL of the repository that the commit hashes of the application refer to, or
  /// `null` if it is not known
  repository: string | null;
}

/// The configuration values returned by `/api/config`
export interface AppConfig {
  preferredHardware: string[];
  applications: Application[];
  /// The application and hardware combinations whose tests can be rerun through Jenkins
  rerunTargets: { application: string; hardware: string }[];
}

export type SortColumn =
  'pixelError' | 'timing' | 'commitHash' | 'timeStamp' | 'application' | 'group' | 'name';

export type SortDirection = 'asc' | 'desc';

/// The images that are stored for each test run
export type ResultImage = 'candidate' | 'reference' | 'difference';
