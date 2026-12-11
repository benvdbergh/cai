// The store contract (contract.ts) against both implementations: the LadybugDB store the engine
// runs on, and the in-memory store the logic tests use.
import { CONTRACT_DIM, describeStoreContract } from "./contract.ts";
import { openStore } from "./ladybug.ts";
import { openMemoryStore } from "./memory.ts";

describeStoreContract("LadybugDB", (dir, model) => openStore(dir, model, { dimensions: CONTRACT_DIM, bufferPoolBytes: 64 * 1024 * 1024 }));
describeStoreContract("in-memory", (_dir, model) => openMemoryStore(model, { dimensions: CONTRACT_DIM }));
