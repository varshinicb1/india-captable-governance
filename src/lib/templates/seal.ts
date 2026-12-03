/**
 * Whether a document carries the company seal, by document type. Since the Companies (Amendment) Act 2015 a
 * common seal is optional, so the seal belongs where Indian practice still expects it and nowhere else:
 * share certificates (Rule 5(3), where the company has a seal) and certified copies of board and members'
 * resolutions. Payroll, HR letters and policies are signed, not sealed. Everything else follows the
 * letterhead's own setting.
 *
 * true = always show, false = never show, undefined = follow the letterhead.
 */
export function sealFor(id: string, shelf?: string): boolean | undefined {
  if (shelf === "board" || shelf === "shareholders") return true;
  if (/^(br-|sr-|cs-board-|cs-share-certificate)/.test(id) || /certificate|certified/.test(id)) return true;
  if (shelf === "people" || shelf === "policies" || id.startsWith("hr-")) return false;
  return undefined;
}
