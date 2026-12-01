import { describe, expect, it } from "vitest";
import { groupShoppingItems, shoppingGroupTotalCents, type ListItem } from "@/lib/finance/agenda-personal";

const items: ListItem[] = [
  { key: "1", description: "Arroz", quantity: 2, cents: 2500, store_name: "Mercado Central" },
  { key: "2", description: "Feijão", quantity: 1, cents: 900, store_name: "Mercado Central" },
  { key: "3", description: "Sabonete", quantity: 3, cents: 500, store_name: "Farmácia" },
  { key: "4", description: "Água", quantity: 1, cents: 300 },
];

describe("organização da lista de compras por loja", () => {
  it("agrupa itens por loja e normaliza itens sem loja", () => {
    const groups = groupShoppingItems(items);
    expect(Object.keys(groups).sort()).toEqual(["Farmácia", "Mercado Central", "Sem loja definida"]);
    expect(groups["Mercado Central"]).toHaveLength(2);
    expect(groups["Sem loja definida"]?.[0]?.description).toBe("Água");
  });

  it("calcula subtotal previsto multiplicando quantidade pelo preço unitário", () => {
    const groups = groupShoppingItems(items);
    expect(shoppingGroupTotalCents(groups["Mercado Central"] ?? [])).toBe(5900);
    expect(shoppingGroupTotalCents(groups["Farmácia"] ?? [])).toBe(1500);
    expect(shoppingGroupTotalCents(items)).toBe(8000);
  });

  it("trata nome de loja vazio como não definido", () => {
    const groups = groupShoppingItems([{ key: "5", description: "Leite", quantity: 1, cents: 450, store_name: "  " }]);
    expect(groups["Sem loja definida"]).toHaveLength(1);
  });
});
