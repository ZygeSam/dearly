export function letterPages(message: string, limit = 600) {
  const pages: string[] = [];
  let page = "";
  for (const paragraph of message.split(/(?<=\n)/u)) {
    if (page && page.length + paragraph.length > limit) {
      pages.push(page);
      page = "";
    }
    for (const word of paragraph.match(/\S+\s*|\s+/gu) ?? []) {
      if (page && page.length + word.length > limit) {
        pages.push(page);
        page = "";
      }
      page += word;
    }
  }
  if (page || !pages.length) pages.push(page);
  return pages;
}

// Measure the rendered type, preserving spaces and grapheme clusters verbatim.
export function fitPages(message: string, fits: (value: string) => boolean) {
  if (fits(message)) return [message];
  const segments = Array.from(
    new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(message),
    (s) => s.index,
  );
  segments.push(message.length);
  const pages: string[] = [];
  let start = 0;
  while (start < segments.length - 1) {
    let lo = start + 1,
      hi = segments.length - 1;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (fits(message.slice(segments[start], segments[mid]))) lo = mid;
      else hi = mid - 1;
    }
    let end = lo;
    if (lo < segments.length - 1 && !/\s/u.test(message[segments[lo]])) {
      for (let n = lo; n > start + (lo - start) * 0.65; n--) {
        if (/\s/u.test(message[segments[n] - 1])) {
          end = n;
          break;
        }
      }
    }
    pages.push(message.slice(segments[start], segments[end]));
    start = end;
  }
  return pages;
}
