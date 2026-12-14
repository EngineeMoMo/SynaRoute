export const DEFAULT_PORTS = {
  "claude-cli": 47100, "claude-desktop": 47102, codex: 47101,
  opencode: 47103, grok: 47104, hermes: 47105, pi: 47106, mcode: 47107,
  openclaw: 47108, omp: 47109, kimi: 47110,
} as const;

export type CategoryType = keyof typeof DEFAULT_PORTS;
export const ROUTING_CATEGORIES = Object.keys(DEFAULT_PORTS) as CategoryType[];
export const AUTO_CONFIG_CATEGORIES = ["claude-cli", "claude-desktop", "codex"] as const;
export type AgentCategory = Exclude<CategoryType, typeof AUTO_CONFIG_CATEGORIES[number]>;

export function usesClaudeTiers(category: CategoryType): boolean {
  return category === "claude-cli" || category === "claude-desktop";
}

export function isAgentCategory(category: CategoryType): category is AgentCategory {
  return !AUTO_CONFIG_CATEGORIES.some((client) => client === category);
}

export function isCategory(value: string): value is CategoryType {
  return Object.prototype.hasOwnProperty.call(DEFAULT_PORTS, value);
}

export function categoryRecord<T>(create: (category: CategoryType) => T): Record<CategoryType, T> {
  return Object.fromEntries(ROUTING_CATEGORIES.map((category) => [category, create(category)])) as Record<CategoryType, T>;
}
