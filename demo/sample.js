// Draws a made-up specimen passport page, so the demo needs no real document.
const checkDigit = (value) =>
  [...value].reduce(
    (sum, c, i) => sum + (c === "<" ? 0 : parseInt(c, 36)) * [7, 3, 1][i % 3],
    0
  ) % 10;
const field = (value) => `${value}${checkDigit(value)}`;

export const createSampleFile = () => {
  const number = field("A00123457");
  const birth = field("900115");
  const expiry = field("320630");
  const optional = field("<<<<<<<<<<<<<<");
  const mrz = [
    "P<BGDRAHMAN<<KARIM".padEnd(44, "<"),
    `${number}BGD${birth}M${expiry}${optional}${checkDigit(number + birth + expiry + optional)}`,
  ];

  const canvas = Object.assign(document.createElement("canvas"), {
    width: 1600,
    height: 1100,
  });
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#000";
  context.font = "40px sans-serif";
  [
    "SPECIMEN - NOT A REAL DOCUMENT",
    "Surname: RAHMAN",
    "Given name: KARIM",
    "Passport No: A00123457",
    "Date of birth: 15 JAN 1990",
    "Date of expiry: 30 JUN 2032",
  ].forEach((text, i) => context.fillText(text, 80, 100 + i * 90));
  context.font = "54px 'DejaVu Sans Mono', 'Courier New', monospace";
  mrz.forEach((line, row) =>
    [...line].forEach((c, i) => context.fillText(c, 80 + i * 33, 920 + row * 80))
  );

  return new Promise((resolve) =>
    canvas.toBlob(
      (blob) => resolve(new File([blob], "sample.png", { type: "image/png" })),
      "image/png"
    )
  );
};
