export type DeviceCategory = "phone" | "tablet" | "laptop" | "desktop" | "custom";

export interface Device {
  id: string;
  name: string;
  category: DeviceCategory;
  /** CSS pixels */
  width: number;
  height: number;
  dpr: number;
  /** Mobile user agent + touch emulation */
  mobile: boolean;
}

const d = (id: string, name: string, category: DeviceCategory, width: number, height: number, dpr: number, mobile = category === "phone" || category === "tablet"): Device =>
  ({ id, name, category, width, height, dpr, mobile });

export const DEVICES: Device[] = [
  d("small-phone", "Small phone", "phone", 320, 568, 2),
  d("galaxy-s24", "Galaxy S24", "phone", 360, 780, 3),
  d("iphone-se", "iPhone SE", "phone", 375, 667, 2),
  d("iphone-16", "iPhone 16", "phone", 393, 852, 3),
  d("pixel-9", "Pixel 9", "phone", 412, 923, 2.625),
  d("galaxy-s24-ultra", "Galaxy S24 Ultra", "phone", 384, 824, 3.75),
  d("iphone-16-pro-max", "iPhone 16 Pro Max", "phone", 440, 956, 3),
  d("galaxy-z-fold", "Galaxy Z Fold (folded)", "phone", 344, 882, 3),
  d("ipad-mini", "iPad mini", "tablet", 744, 1133, 2),
  d("galaxy-tab-s9", "Galaxy Tab S9", "tablet", 800, 1280, 2),
  d("ipad-air", "iPad Air 11″", "tablet", 820, 1180, 2),
  d("surface-pro", "Surface Pro", "tablet", 912, 1368, 2),
  d("ipad-pro-13", "iPad Pro 13″", "tablet", 1032, 1376, 2),
  d("chromebook", "Chromebook", "laptop", 1280, 800, 1),
  d("laptop-hd", "Laptop HD", "laptop", 1366, 768, 1),
  d("laptop-wxga", "Laptop 1440", "laptop", 1440, 900, 1),
  d("macbook-air-13", "MacBook Air 13″", "laptop", 1470, 956, 2),
  d("macbook-pro-14", "MacBook Pro 14″", "laptop", 1512, 982, 2),
  d("macbook-pro-16", "MacBook Pro 16″", "laptop", 1728, 1117, 2),
  d("desktop-fhd", "Desktop 1080p", "desktop", 1920, 1080, 1),
  d("desktop-qhd", "Desktop 1440p", "desktop", 2560, 1440, 1),
  d("imac-24", "iMac 24″", "desktop", 2240, 1260, 2),
  d("ultrawide", "Ultrawide", "desktop", 3440, 1440, 1),
];

export const DEFAULT_SELECTION = ["iphone-16", "ipad-air", "macbook-air-13"];

export const CATEGORY_LABEL: Record<DeviceCategory, string> = {
  phone: "Phones",
  tablet: "Tablets",
  laptop: "Laptops",
  desktop: "Desktops",
  custom: "Your sizes",
};
