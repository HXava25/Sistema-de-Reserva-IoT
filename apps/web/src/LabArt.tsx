import { useId } from "react";
type Point = [number, number, number];
const p = ([x, y, z]: Point) => [x - y, (x + y) * 0.43 - z].join(",");
function face(points: Point[], color: string, line = "#809cc4", width = 0.65) {
  return (
    <polygon
      points={points.map(p).join(" ")}
      fill={color}
      stroke={line}
      strokeWidth={width}
      strokeLinejoin="round"
    />
  );
}
function wire(points: Point[], color = "#61caff", w = 1) {
  return (
    <polyline
      points={points.map(p).join(" ")}
      fill="none"
      stroke={color}
      strokeWidth={w}
      strokeLinecap="round"
    />
  );
}
function box(
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  h: number,
  top = "#59749c",
  front = "#233955",
  side = "#142442",
  line = "#809bc2",
) {
  const a = x + w,
    b = y + d,
    c = z + h;
  return (
    <g>
      {face(
        [
          [x, b, z],
          [a, b, z],
          [a, b, c],
          [x, b, c],
        ],
        front,
        line,
      )}
      {face(
        [
          [a, y, z],
          [a, b, z],
          [a, b, c],
          [a, y, c],
        ],
        side,
        line,
      )}
      {face(
        [
          [x, y, c],
          [a, y, c],
          [a, b, c],
          [x, b, c],
        ],
        top,
        line,
      )}
    </g>
  );
}
const repeat = (n: number, draw: (i: number) => React.ReactNode) =>
  Array.from({ length: n }, (_, i) => <g key={i}>{draw(i)}</g>);
function station(x: number, y: number, screen: string) {
  return (
    <g transform={"translate(" + p([x, y, 0]) + ")"}>
      {box(1, 1, 0, 3, 28, 23)}
      {box(48, 1, 0, 3, 28, 23)}
      {box(0, 0, 23, 53, 30, 3, "#a4c2e4")}
      {box(17, 4, 26, 15, 9, 1)}
      {box(23, 6, 27, 3, 3, 7)}
      {box(6, 6, 32, 37, 2, 23, "#8cadce", "#081a30")}
      {face(
        [
          [8, 8, 34],
          [41, 8, 34],
          [41, 8, 53],
          [8, 8, 53],
        ],
        screen,
        "#88ceff",
      )}
      {repeat(4, (i) =>
        wire(
          [
            [11 + (i % 2) * 3, 8, 49 - i * 3],
            [22 + i * 3, 8, 49 - i * 3],
          ],
          i % 2 ? "#70b4ff" : "#97efff",
          0.8,
        ),
      )}
      {box(12, 17, 26, 22, 8, 1, "#263652")}
      {box(39, 18, 26, 4, 6, 1)}
      {wire(
        [
          [15, 46, 1],
          [34, 46, 1],
        ],
        "#102239",
        3,
      )}
      {wire(
        [
          [25, 37, 1],
          [25, 54, 1],
        ],
        "#102239",
        3,
      )}
      {box(24, 44, 1, 2, 2, 12)}
      {box(16, 35, 13, 19, 18, 4, "#30486c")}
      {box(16, 50, 16, 19, 4, 19, "#6385ad", "#172a49")}
      {wire(
        [
          [19, 54, 31],
          [31, 54, 31],
        ],
        "#5488b5",
      )}
    </g>
  );
}
export function LabArt() {
  const id = useId(),
    screen = "url(#" + id + ")";
  return (
    <svg className="art" viewBox="-310 -115 650 370" aria-hidden="true">
      <defs>
        <linearGradient id={id} x2="1" y2="1">
          <stop stopColor="#2d9ced" />
          <stop offset=".5" stopColor="#2053ac" />
          <stop offset="1" stopColor="#132748" />
        </linearGradient>
      </defs>
      <g opacity=".55">
        {repeat(7, (i) => {
          const x = 25 + i * 27,
            color = i % 3 ? "#408ddd" : "#f9bd4e";
          return (
            <>
              {wire(
                [
                  [x, 175, -10],
                  [x, 221 + i * 3, -10],
                  [x - 28, 249 + i * 3, -10],
                  [x - 28, 310, -10],
                ],
                color,
              )}
              {wire(
                [
                  [220, x, -10],
                  [260, x, -10],
                  [286, x - 26, -10],
                  [359, x - 26, -10],
                ],
                color,
              )}
              {wire(
                [
                  [x, 0, -10],
                  [x, -75, -10],
                  [x + 20, -95, -10],
                  [x + 20, -143, -10],
                ],
                color,
              )}
              <circle
                cx={x - 338}
                cy={(x + 282) * 0.43 + 10}
                r="3"
                fill={color}
              />
            </>
          );
        })}
      </g>
      {box(-6, -6, -27, 242, 202, 12, "#213c64", "#192b4b", "#101e38")}
      <g className="shine">
        {box(-4, -4, -15, 238, 198, 3, "#499efe", "#58c7ff", "#ffbe48")}
      </g>
      {box(-5, -5, -12, 240, 200, 12, "#354e74")}
      {repeat(9, (i) =>
        wire(
          [
            [i * 26, 0, 0],
            [i * 26, 190, 0],
          ],
          "#637da1",
          0.55,
        ),
      )}
      {repeat(8, (i) =>
        wire(
          [
            [0, i * 26, 0],
            [230, i * 26, 0],
          ],
          "#637da1",
          0.55,
        ),
      )}
      {box(0, 0, 0, 230, 6, 95, "#aac6e4", "#243d61")}
      {box(0, 6, 0, 6, 184, 95, "#aac6e4", "#253c5a", "#264671")}
      {repeat(5, (i) =>
        box(6, 10 + i * 35, 16, 1, 31, 64, "#7fbdf0", "#16263d", screen),
      )}
      <g className="shine">
        {wire(
          [
            [7, 184, 89],
            [7, 7, 89],
            [222, 7, 89],
          ],
          "#ffe195",
          3,
        )}
        {wire(
          [
            [7, 184, 5],
            [7, 7, 5],
            [222, 7, 5],
          ],
          "#71cbff",
          2,
        )}
      </g>
      {box(35, 6, 28, 94, 3, 52, "#7cb9ec", "#0e203b")}
      {face(
        [
          [37, 9, 30],
          [127, 9, 30],
          [127, 9, 78],
          [37, 9, 78],
        ],
        screen,
      )}
      <g transform="matrix(1 .43 0 1 40 -24)" fill="#e3f5ff">
        <text fontSize="23" fontWeight="800">
          FIS
        </text>
      </g>
      {repeat(6, (i) =>
        wire(
          [
            [94 + i * 4, 9, 42],
            [94 + i * 4, 9, 51 + ((i * 7) % 17)],
          ],
          "#66caff",
          2,
        ),
      )}
      {repeat(2, (i) => (
        <g transform={"translate(" + p([165 + 31 * i, 9, 0]) + ")"}>
          {box(0, 0, 0, 29, 30, 80, "#50698c", "#101d32")}
          {repeat(9, (j) => (
            <>
              {box(3, 30, 6 + j * 8, 23, 1, 6, "#283b5a", "#172e50")}
              {wire(
                [
                  [6, 31, 9 + j * 8],
                  [13, 31, 9 + j * 8],
                ],
                j % 3 ? "#60cbff" : "#ffc861",
                1.6,
              )}
            </>
          ))}
        </g>
      ))}
      {repeat(2, (j) =>
        repeat(3, (i) => station(20 + i * 65, 49 + j * 69, screen)),
      )}
      {box(226, 44, 0, 4, 141, 23, "#97bfdc", "#274467", "#18345b")}
      <g className="shine">
        {wire(
          [
            [230, 47, 20],
            [230, 180, 20],
          ],
          "#6bd5ff",
          2,
        )}
        {wire(
          [
            [4, 193, -5],
            [98, 193, -5],
          ],
          "#ffe19c",
          2,
        )}
      </g>
    </svg>
  );
}
