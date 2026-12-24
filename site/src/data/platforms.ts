/** 可下载的平台。名称、系统要求和包的叫法在词条 platform.<id>.* 里。 */
export type PlatformId = "windows" | "macos" | "linux";

export interface Platform {
  id: PlatformId;
  /** 从 GitHub 发布的文件里认出主安装包 */
  assetPattern: RegExp;
  /**
   * 同一平台的其他架构和包格式，和主安装包并排给出。
   *
   * 不按浏览器信息猜 Mac 的架构：Safari 在 Apple 芯片上也自称 Intel，猜必错，
   * 而拿错架构的 dmg 报的是「已损坏，无法打开」，用户看不出是下错了。
   */
  extraDownloads?: { label: string; assetPattern: RegExp }[];
}

export const platforms: Platform[] = [
  { id: "windows", assetPattern: /_x64-setup\.exe$/i },
  {
    id: "macos",
    // 一次发布有两个 dmg，必须写明架构
    assetPattern: /_aarch64\.dmg$/i,
    extraDownloads: [{ label: "Intel", assetPattern: /_x64\.dmg$/i }],
  },
  {
    id: "linux",
    assetPattern: /_amd64\.AppImage$/i,
    extraDownloads: [
      { label: "deb", assetPattern: /_amd64\.deb$/i },
      { label: "rpm", assetPattern: /\.x86_64\.rpm$/i },
    ],
  },
];
