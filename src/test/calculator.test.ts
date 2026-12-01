import { describe, expect, it } from "vitest";
import { evaluateMathExpression, formatCalculatorResult } from "@/lib/finance/calculator";

describe("calculadora científica", () => {
  it("respeita precedência e potência associativa à direita", () => {
    expect(evaluateMathExpression("2+3*4")).toBe(14);
    expect(evaluateMathExpression("2^3^2")).toBe(512);
    expect(evaluateMathExpression("-2^2")).toBe(-4);
    expect(evaluateMathExpression("(-2)^2")).toBe(4);
    expect(evaluateMathExpression("2^-2")).toBe(0.25);
  });

  it("avalia funções científicas em graus e radianos", () => {
    expect(evaluateMathExpression("sin(90)", "DEG")).toBe(1);
    expect(evaluateMathExpression("sin(pi/2)", "RAD")).toBe(1);
    expect(evaluateMathExpression("sqrt(81)")).toBe(9);
    expect(evaluateMathExpression("log(1000)")).toBe(3);
  });

  it("suporta multiplicação implícita, porcentagem e fatorial", () => {
    expect(evaluateMathExpression("2pi")).toBeCloseTo(2 * Math.PI);
    expect(evaluateMathExpression("5!")).toBe(120);
    expect(evaluateMathExpression("50%")).toBe(0.5);
  });

  it("rejeita divisão por zero, funções inválidas e entrada executável", () => {
    expect(() => evaluateMathExpression("1/0")).toThrow("Divisão por zero");
    expect(() => evaluateMathExpression("unknown(2)")).toThrow("Função desconhecida");
    expect(() => evaluateMathExpression("globalThis.alert(1)")).toThrow();
  });

  it("formata resultado com vírgula decimal", () => {
    expect(formatCalculatorResult(12.5)).toBe("12,5");
  });
});
