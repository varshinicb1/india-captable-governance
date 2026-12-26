import Link from "next/link";
import { boardFormat, templateLink, type BoardFormatId } from "@/lib/guides/board-formats";
import { FormatSheet, textLink } from "./guide";

/** One board resolution from the template library, ready to copy. */
export function BoardFormat({ id, title }: { id: BoardFormatId; title?: string }) {
  const f = boardFormat(id);
  return (
    <FormatSheet id={id} title={title ?? f.title} text={f.text}>
      Replace everything in [square brackets].{" "}
      <Link href={templateLink(id)} className={textLink}>
        Or fill this one in Stakethread
      </Link>
      , which adds your company&apos;s details for you.
    </FormatSheet>
  );
}

/** Board process that holds for every resolution here. */
export const BOARD_PROCESS = [
  { title: "Give notice", body: "Send every director at least 7 days' written notice of the meeting. Urgent business can go on shorter notice if the conditions in section 173(3) are met." },
  { title: "Have a quorum", body: "One-third of the directors or two directors, whichever is higher. Directors who join by video count." },
  { title: "Write the minutes", body: "Enter the resolution in the minutes book within 30 days of the meeting. The certified copy you hand out must match it word for word." },
];
