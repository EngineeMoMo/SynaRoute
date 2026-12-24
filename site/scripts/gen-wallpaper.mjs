/**
 * 生成首页的壁纸：public/wallpaper-light.webp 和 public/wallpaper-dark.webp。
 *
 *   node scripts/gen-wallpaper.mjs    改了品牌色或下面的参数后重跑
 *
 * 画的是几条从一处出发、向右散开的宽带，对应「一个请求分到不同线路」。颜色围绕品牌紫，
 * 夹一条暖色和一条蓝色。逐像素计算，在浏览器的画布里编码成 WebP；同样的参数每次结果一致。
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launchChrome } from "./chrome.mjs";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "../public");
const SIZE = { width: 2400, height: 1350 };

/** back 是最上面的底色；bands 从后往前，每条是「迎光的一边」和「背光的一边」；shadow 是投影的颜色。 */
const THEMES = {
  light: {
    back: ["#F1EDFF", "#CFC5FF"],
    shadow: "#4B3BB8",
    strength: 0.42,
    rim: 0.32,
    bands: [
      ["#DDD3FF", "#A897FF"],
      ["#FFD0BF", "#FF8DA6"],
      ["#C7ACFF", "#8A69FB"],
      ["#A6CBFF", "#4F7DF8"],
      ["#9382FF", "#5A48F0"],
      ["#7D6DFF", "#4432D4"],
      ["#6152F4", "#291D9C"],
    ],
  },
  dark: {
    back: ["#231A4C", "#0E0A1F"],
    shadow: "#030209",
    strength: 0.72,
    rim: 0.2,
    bands: [
      ["#4636A0", "#1E1548"],
      ["#A8507F", "#3A1C55"],
      ["#6A4DE0", "#2B1C73"],
      ["#3C6FD6", "#182868"],
      ["#6B59F8", "#281F85"],
      ["#5444DA", "#1C1465"],
      ["#3A2DB0", "#0E093C"],
    ],
  },
};

/** 在页面里执行，只能用参数传进来的东西。 */
function paint({ width, height, theme }) {
  const linear = (hex) => [1, 3, 5].map((at) => (Number.parseInt(hex.slice(at, at + 2), 16) / 255) ** 2.2);
  const mix = (a, b, t) => a.map((value, at) => value + (b[at] - value) * t);
  const smooth = (from, to, x) => {
    const t = Math.max(0, Math.min(1, (x - from) / (to - from)));
    return t * t * (3 - 2 * t);
  };
  const back = theme.back.map(linear);
  const bands = theme.bands.map((pair) => pair.map(linear));
  const shadow = linear(theme.shadow);
  // 下面的尺寸按 900 高来写，再换算到实际大小
  const unit = height / 900;
  const angle = -0.32;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];

  /** 第 index 条带子的上边缘。open 是 0 时并在一起，是 1 时完全散开。 */
  const edge = (index, u) => {
    const open = smooth(-1100, 900, u);
    const lane = index - (bands.length - 1) / 2;
    const wave = 120 * Math.sin(u / 460 + 0.5) + 46 * Math.sin(u / 210 + index * 0.34);
    return 70 + wave * (0.55 + 0.45 * open) + lane * (26 + 118 * open) + 34 * open * Math.sin(u / 330 + index * 0.9);
  };

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  const image = context.createImageData(width, height);
  const pixels = image.data;
  // 一点固定的颗粒，大面积的过渡才不会出现一圈圈的色带
  let seed = 7;
  const grain = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 1.8;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const px = (x - width / 2) / unit;
      const py = (y - height / 2) / unit;
      const u = px * cos - py * sin;
      const v = px * sin + py * cos;
      let color = mix(back[0], back[1], smooth(-560, 520, v + u * 0.12));
      for (let index = 0; index < bands.length; index++) {
        const at = edge(index, u);
        const slope = edge(index, u + 1) - at;
        const distance = (v - at) / Math.sqrt(1 + slope * slope);
        if (distance < 0) {
          // 前面这条投在后面的影子：贴着边最深，往外很快变淡
          const dark = theme.strength * (0.62 * Math.exp(distance / 34) + 0.38 * Math.exp(distance / 110));
          color = mix(color, color.map((value, at2) => value * shadow[at2] * 1.4), dark);
          if (distance < -1 / unit) continue;
        }
        const depth = Math.max(0, distance);
        let own = mix(bands[index][0], bands[index][1], 1 - Math.exp(-depth / 120));
        const light = theme.rim * (Math.exp(-depth / 5) + 0.34 * Math.exp(-depth / 54));
        own = own.map((value) => value + (1 - value) * light);
        color = mix(color, own, smooth(-0.7 / unit, 0.7 / unit, distance));
      }
      const at = (y * width + x) * 4;
      const noise = grain();
      for (let channel = 0; channel < 3; channel++) {
        pixels[at + channel] = Math.max(0, Math.min(1, color[channel])) ** (1 / 2.2) * 255 + noise;
      }
      pixels[at + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  return canvas.toDataURL("image/webp", 0.86);
}

const chrome = await launchChrome();
try {
  await Promise.all(
    Object.entries(THEMES).map(async ([name, theme]) => {
      const tab = await chrome.newTab({ width: 400, height: 300 });
      const url = await tab.evaluate(`(${paint})(${JSON.stringify({ ...SIZE, theme })})`);
      const bytes = Buffer.from(url.split(",")[1], "base64");
      writeFileSync(join(OUT, `wallpaper-${name}.webp`), bytes);
      console.log(`wallpaper-${name}.webp  ${(bytes.length / 1024).toFixed(0)} KB`);
    }),
  );
} finally {
  await chrome.close();
}
