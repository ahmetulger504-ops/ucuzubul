import { FrenchFuelProvider } from "@ucuzubul/core";
let provider: FrenchFuelProvider | undefined;
export const getFranceFuelProvider = () => (provider ??= new FrenchFuelProvider());
