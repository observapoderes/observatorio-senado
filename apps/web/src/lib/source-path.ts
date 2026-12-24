export function encodeSourceSegment(segment: string): string {
  return encodeURIComponent(segment)
    .replaceAll('~', '%7E')
    .replaceAll('%', '~')
}

export function decodeSourceSegment(segment: string): string {
  return decodeURIComponent(segment.replaceAll('~', '%'))
}
