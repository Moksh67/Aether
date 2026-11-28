function isSameApplicationPage(requestingUrl, applicationUrl) {
  try {
    const requestUrl = new URL(requestingUrl);
    const appUrl = new URL(applicationUrl);
    if (requestUrl.protocol === 'file:' || appUrl.protocol === 'file:') {
      return requestUrl.protocol === 'file:' && requestUrl.href === appUrl.href;
    }
    return requestUrl.origin === appUrl.origin;
  } catch {
    return false;
  }
}

export function canGrantMicrophonePermission({
  permission,
  mediaTypes,
  isMainFrame,
  requestingUrl,
  applicationUrl,
  isApplicationWindow,
  isExpanded,
}) {
  return (
    permission === 'media' &&
    isMainFrame === true &&
    Array.isArray(mediaTypes) &&
    mediaTypes.length === 1 &&
    mediaTypes[0] === 'audio' &&
    isApplicationWindow === true &&
    isExpanded === true &&
    isSameApplicationPage(requestingUrl, applicationUrl)
  );
}
