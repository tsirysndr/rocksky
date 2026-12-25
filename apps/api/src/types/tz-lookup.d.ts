declare module "tz-lookup" {
  /** IANA time zone name for a coordinate, e.g. "Europe/London". */
  export default function tzlookup(latitude: number, longitude: number): string;
}
