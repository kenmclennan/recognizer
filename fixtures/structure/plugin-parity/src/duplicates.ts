export interface Entry {
  price: number;
  quantity: number;
}

export interface Line {
  cost: number;
  count: number;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function total(items: Entry[], rate: number): number {
  let sum = 0;
  for (const item of items) {
    if (item.price > 0) {
      sum += item.price * item.quantity;
    }
  }
  const tax = roundMoney(sum * rate);
  return sum + tax;
}

export function sumWithLevy(lines: Line[], percent: number): number {
  let sum = 0;
  for (const line of lines) {
    if (line.cost > 0) {
      sum += line.cost * line.count;
    }
  }
  const levy = roundMoney(sum * percent);
  return sum + levy;
}
