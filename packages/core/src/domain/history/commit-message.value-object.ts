export interface CommitDetail {
  readonly author: string;
  readonly time: number;
  readonly subject: string;
  readonly body: string;
}

export interface BranchTip {
  readonly author: string;
  readonly time: number;
  readonly subject: string;
}

export class CommitMessage {
  private constructor() {}

  static parse(text: string | null): CommitDetail | null {
    if (text === null) {
      return null;
    }

    const fields = text.split("\u001f");

    if (fields.length < 3) {
      return null;
    }

    const [author = "", time = ""] = fields;
    const seconds = Number(time.trim());

    if (time.trim() === "" || !Number.isFinite(seconds)) {
      return null;
    }

    const message = fields.slice(2).join("\u001f").replace(/\r\n/g, "\n");
    const newline = message.indexOf("\n");
    const subject = (newline < 0 ? message : message.slice(0, newline)).trim();
    const body = newline < 0 ? "" : message.slice(newline + 1).trim();

    return { author: author.trim(), time: seconds, subject, body };
  }

  static tip(text: string | null): BranchTip | null {
    const detail = CommitMessage.parse(text);

    return detail === null
      ? null
      : { author: detail.author, time: detail.time, subject: detail.subject };
  }
}
