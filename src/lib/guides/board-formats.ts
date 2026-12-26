import { parseTemplateFile, renderTemplate, templateLabels } from "@/lib/templates/engine";
// Written by scripts/build-templates.mjs from templates/src/board, only for the few formats the guides print.
// The rest of the library stays out of the Worker bundle.
import sources from "./board-formats.json";

export type BoardFormatId = keyof typeof sources;

const ALLOTTEE = "[Name of allottee], [number of shares], [amount received]";
const EMPLOYEE = "[Name of employee], [designation], [number of options]";
const SIGNATORY = "[Name], [designation]";

/** Choices and list lines that a blank cannot stand for. Everything else prints as a labelled blank. */
const VALUES: Record<BoardFormatId, Record<string, string>> = {
  "br-allotment": {
    shareType: "equity shares",
    route: "private placement (s.42 and s.62(1)(c))",
    srDate: "[date of special resolution]",
    premium: "[premium]",
    allottees: `${ALLOTTEE}\n${ALLOTTEE}`,
  },
  "br-esop-plan": { committee: "the Board", poolPct: "[percentage]" },
  "br-esop-grant": { grants: `${EMPLOYEE}\n${EMPLOYEE}` },
  "br-additional-director": { category: "Executive or Non-executive" },
  "br-director-resignation": {},
  "br-bank-account": { mode: "jointly by any two", signers: `${SIGNATORY}\n${SIGNATORY}` },
  "br-change-signatories": { mode: "jointly by any two", remove: SIGNATORY, add: SIGNATORY },
};

export const BOARD_FORMAT_IDS = Object.keys(VALUES) as BoardFormatId[];

/**
 * The template as plain text with [labelled blanks]. Always worded for a board meeting: an issue of securities
 * has to be decided at one (s.179(3)), so a format for circulation would be wrong for some of these.
 */
export function boardFormat(id: BoardFormatId): { title: string; text: string } {
  const tpl = parseTemplateFile(sources[id]);
  const ctx = { ...VALUES[id], passedBy: "Board meeting", signatory: { din: "[DIN]" } };
  const { text } = renderTemplate(tpl.body, ctx, { ...templateLabels(tpl), meetingDate: "Date of meeting", meetingTime: "Time of meeting", meetingPlace: "Place of meeting" });
  return {
    title: tpl.title,
    text: text
      .replace(/\[\[blank:([^\]]*)\]\]/g, "[$1]")
      .replace(/\[\[sign:(.*?)\|(.*?)\]\]/g, "______________________\n$1\n$2")
      .trim(),
  };
}

/** Where the button on a format leads: the same template, open in the library, after sign-up. */
export const templateLink = (id: BoardFormatId) => `/auth?mode=register&next=${encodeURIComponent(`/templates?t=${id}`)}`;
