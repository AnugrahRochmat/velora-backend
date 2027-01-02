// What a ride is, in the product's words. `null` means "not recorded", never 0 (AC-10).

export interface Reading {
  secondsFromStart: number;
  latitude: number | null;
  longitude: number | null;
  altitudeM: number | null;
  speedKmh: number | null;
  heartRateBpm: number | null;
  cadenceRpm: number | null;
}

/** Elevation along the distance, as it is saved and sent. */
export interface RideShape {
  /** Highest minus lowest point, in metres. */
  reliefM: number;
  points: { distanceShare: number; aboveLowestM: number }[];
}

export interface Ride {
  /** UTC, whole seconds, such as 2020-01-01T06:00:00Z. Two rides never share it. */
  startedAt: string;
  distanceKm: number;
  ridingSeconds: number;
  totalSeconds: number;
  averageSpeedKmh: number | null;
  averageHeartRateBpm: number | null;
  averageCadenceRpm: number | null;
  climbingM: number | null;
  /** Null when the ride has no elevation readings. */
  shape: RideShape | null;
  readings: Reading[];
}

/** A stop the bike computer paused, in seconds from the start. */
export interface Pause {
  from: number;
  to: number;
}

export interface RecordedReading extends Reading {
  distanceKm: number | null;
}

/** What a file says, before any ride rule is applied. */
export interface Recording {
  startedAt: Date;
  totals: {
    distanceKm?: number | undefined;
    ridingSeconds?: number | undefined;
    totalSeconds?: number | undefined;
    speedKmh?: number | undefined;
    heartRateBpm?: number | undefined;
    climbingM?: number | undefined;
  };
  readings: RecordedReading[];
  pauses: Pause[];
}
