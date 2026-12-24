const base =
  "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold leading-none transition-colors duration-150";

/** 大按钮的形状，颜色由用的地方给 */
export const largeButton = `${base} h-[50px] px-7 text-[1.0625rem]`;

/** 主按钮，一屏里最多一个。站内跳转用 <Link className={solidButton}>，下载和外链用 <a>。 */
export const solidButton = `${largeButton} bg-primary-solid text-primary-foreground hover:bg-primary-deep`;

/** 灰底：和主按钮并排的次要操作。quiet 在 styles.css 里，放在白底、灰底和黑底上都看得出来。 */
export const quietTone = "quiet text-text-primary";
export const quietButton = `${largeButton} ${quietTone}`;

/** 小一号的按钮：顶栏和演示里用，颜色由用的地方给 */
export const smallButton = `${base} h-8 px-4 text-[0.875rem]`;
