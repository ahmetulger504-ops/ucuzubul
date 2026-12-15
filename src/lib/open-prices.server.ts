import { OpenPricesProvider } from "@ucuzubul/core";
let provider: OpenPricesProvider | undefined;
export const getOpenPricesProvider = () => (provider ??= new OpenPricesProvider());
