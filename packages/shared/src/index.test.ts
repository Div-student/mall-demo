import { describe, it, expect } from "vitest";
import type { Banner, Product } from "./index.js";

describe("shared types", () => {
  it("Banner interface is usable", () => {
    const banner: Banner = { id: "b1", imageUrl: "https://example.com/img.png" };
    expect(banner.id).toBe("b1");
  });

  it("Product interface is usable", () => {
    const product: Product = { id: "p1", name: "test", price: 9.9, imageUrl: "x" };
    expect(product.price).toBe(9.9);
  });
});
