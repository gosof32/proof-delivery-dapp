// Proof-of-Delivery Subscription contract on GenLayer Studionet.
// Override with VITE_CONTRACT_ADDRESS to point the app at your own deployment.
// The default is the reference deployment from gosof32/genlayer-proof-delivery-subscription,
// deployed 2026-12-07 via GenLayer Studio (deploy tx 0xf7edaa1d1d643a526c1bf638318dd82bbcb1971523798c4e47cfd934cd4a03d9).
export const DEFAULT_CONTRACT = "0x7bD94AcEf548DF1D5fF43CF8F1821D7E3146f3D2";
export const CONTRACT_ADDRESS = ((import.meta.env?.VITE_CONTRACT_ADDRESS ?? "").trim() || DEFAULT_CONTRACT);
export const NETWORK = "studionet";
export const CHAIN_ID = 61999;
export const CHAIN_ID_HEX = "0xF22F"; // 61999
export const RPC_URL = "https://studio.genlayer.com/api";
export const EXPLORER_BASE = "https://explorer-studio.genlayer.com";
export const CONTRACT_REPO = "https://github.com/gosof32/genlayer-proof-delivery-subscription";
export const APP_REPO = "https://github.com/gosof32/proof-delivery-dapp";
export const GEN_DECIMALS = 18;

// Demo subscription created at deploy time (2026-12-07): provider = subscriber =
// deployer wallet, 0.000001 GEN/period, 7-day periods, Atom source gosof32.atom,
// deliverable "weekly progress report". Period 1 ends 2026-12-14.
export const DEMO_SUBSCRIPTION_ID = 1;
