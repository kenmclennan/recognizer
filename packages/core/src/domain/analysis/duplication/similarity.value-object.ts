export class Similarity {
  constructor(readonly score: number) {}

  rounded(): number {
    const score = this.score;
    const rounded = score.toFixed(3);
    const exact = score.toFixed(100);
    const tail = exact.slice(exact.indexOf(".") + 4);

    if (/^50*$/.test(tail)) {
      const truncated = exact.slice(0, exact.indexOf(".") + 4);
      const last = Number(truncated.slice(-1));

      return Number(last % 2 === 0 ? truncated : rounded);
    }

    return Number(rounded);
  }

  percent(): number {
    const percent = this.score * 100;
    const floor = Math.floor(percent);

    if (percent - floor === 0.5) {
      return floor % 2 === 0 ? floor : floor + 1;
    }

    return Math.round(percent);
  }
}
