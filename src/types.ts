export type Entry = {
  id: string;
  issuer: string;
  account: string;
  name: string;
  code: string;
  remaining: number;
  period: number;
  algorithm: string;
};

export type ThemeMode = "dark" | "light";

export type AddMethodTab = "qr" | "manual" | "uri";

export type ToastMessage = {
  id: number;
  text: string;
  tone: "success" | "info" | "error";
};
