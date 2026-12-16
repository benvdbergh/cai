# Deep Research Report: ArchiMate elements or business types for the CAI core model

**Research Query:** Must the node types and domains of a CAI workspace be ArchiMate elements and layers (option B), business-defined types and domains (option A), or business-named types that each specialize one ArchiMate element (option C)?
**Date:** 2026-12-15
**Duration:** about 45 minutes
**Sources Consulted:** 61 external sources, 8 local files
**Research Branches:** 4, plus 1 gap-fill cycle
**Status:** input for a decision. This report changes no blueprint statement. Section 9 lists the proposed changes.

---

## Executive Summary

Use option C. Keep business names for types, for example `Customer`, `CustomerProject` and `Contract`. Give each type exactly one parent element from a neutral element-kind vocabulary. That vocabulary follows the ArchiMate element set, in the same way as the relation vocabulary follows the ArchiMate relationships. Keep domains as business areas. Derive the ArchiMate layer of a node from the element kind of its type. Do not use the layer as a partition.

The evidence for this recommendation is strong on four points:

1. **ArchiMate 4 changed the element set.** The Open Group published ArchiMate 4 on 27 April 2026 [1]. It removes Contract, Constraint, Gap, Representation and the interaction elements. It merges the behavior elements into one generic Process, Function, Event and Service. It replaces Business Role with a generic Role. It renames "layer" to "domain" [1][4]. Under option B, the draft types `Contract`, `BusinessProcess` and `CustomerSegment` stop being valid types. ArchiMate 4 recommends specialization to keep the removed distinctions: a contract becomes a specialization of Business Object [4][5][6].
2. **ArchiMate is a language for architecture types, not for operational records.** The specification says it focuses "on the modeling of types, not instances" [8], and ArchiMate 4 keeps that position [5]. Practitioners warn that an EA repository dies when it becomes a master data system [15]. A typed CAI core holds instance-level customers, projects and offers. ArchiMate can classify those nodes. It cannot be their schema alone.
3. **LLM extraction works better with domain names and definitions.** A domain ontology scored F1 0.355 and a generic upper-level ontology scored 0.156 on the same extraction task [37]. Human-written label definitions gave about 30% relative gain [39]. Guidelines in the prompt gave +13 F1 [40]. Accuracy falls as the label set grows [43][44]. No study compares ArchiMate type names with business names directly. The nearest evidence favors business names with a definition and a mapping to the standard [37].
4. **EA tools put business names on top of the standard.** Bizzdesign, Sparx and Archi tie each business-named type to exactly one ArchiMate element [22][25][19]. TOGAF and BIAN map their business entities onto ArchiMate elements [32][33]. LeanIX and Ardoq use business-named types without a formal ArchiMate link [27][28][30]. Archi 5.9 exports a specialization as a `specialization` property on the parent element and imports it back [20].

**Key Findings:**

1. ArchiMate 4 is current. No tool that the user can use supports it yet, and no ArchiMate 4 exchange format exists [21][24][57][18].
2. The ArchiMate specialization rule gives option C its consistency: a specialized element inherits the allowed relationships of its parent [11].
3. Layers and aspects classify element types. Business domains group element instances. They are two different axes [11][52][15].
4. In CAI, "domain" means a business area and "layer" means core or working. ArchiMate 4 now uses "domain" for its former layers. Both words collide [1][L2].
5. CAI's own pipeline already has the right shape for option C: the relation vocabulary is neutral and follows ArchiMate relationships (D27), and the classifier selects the domain before the type (FEAT-024).

**Strategic Recommendation:** Adopt option C with a neutral element-kind vocabulary for types (section 7). Keep the nine draft types with four changes: `Contract` gets the parent Business Object, `BusinessProcess` gets the parent Process, `CustomerSegment` gets a weak parent and needs the product owner's choice, and `Assessment` gets a `kind` property and a definition that names customer feedback. Write a definition with examples for every type, because definitions have the largest measured effect on LLM accuracy. Adding the vocabulary changes approved blueprint text and needs the product owner's OK (section 9).

---

## Table of Contents

- [1. The decision and the use case](#1-the-decision-and-the-use-case)
- [2. ArchiMate as a model for business and product data](#2-archimate-as-a-model-for-business-and-product-data)
- [3. Hybrid and alternative metamodels](#3-hybrid-and-alternative-metamodels)
- [4. Typed knowledge graphs for LLM agents](#4-typed-knowledge-graphs-for-llm-agents)
- [5. Domains and layers](#5-domains-and-layers)
- [6. Decision matrix](#6-decision-matrix)
- [7. Recommendation for types](#7-recommendation-for-types)
- [8. Implications for the nine-type draft](#8-implications-for-the-nine-type-draft)
- [9. Blueprint statements that would change](#9-blueprint-statements-that-would-change)
- [10. Hook: implications_for_enterprise_model](#10-hook-implications_for_enterprise_model)

---

## 1. The decision and the use case

**Confidence:** HIGH (local sources)

The blueprint states the dilemma in three places:

- The product core says: "Each company models itself. The engine supplies the method, not a model, and does not name an external framework." [L1]
- The architecture document says: "The modeling method, domains, relation vocabulary and viewpoints follow ArchiMate practice, but the platform never refers to ArchiMate in its model files, views or tools (D27)." [L3]
- The decision log records D27: "No external framework is named in the product; the vocabulary is neutral". [L4]

The relation vocabulary in 03 already applies a hybrid rule to relations. The company names the relation (`RUNS_ON`). The relation may also declare one term from a small neutral vocabulary (composition, serving, realization). The terms are the ArchiMate relationships without the ArchiMate name [L2]. Types have no equivalent today. The user's workspace has 13 types and 15 relations in 7 business domains [L5].

The use case: 105 review-queue edge suggestions all used the engine link DESCRIBES. A review found that most notes describe a subject that the model cannot hold yet. The subjects are customers, customer projects, requirements, assessments and feedback, contracts and offers, interfaces, business processes and enablement deliverables. A draft outside this repository proposes 9 new types and 17 relations [L6]. The user wants every node to be an ArchiMate element in the end.

An earlier workspace proposal in the user's vault rejects some of the same types: "Do not add Segment, Job, Process, Policy, Person, Asset, Release, BusinessObject, or Initiative. Do not add a product-requirement type." [L7] The draft adds `CustomerSegment`, `BusinessProcess` and `Requirement`. The user must decide which of the two documents applies. This report treats the newer draft as the current intent.

---

## 2. ArchiMate as a model for business and product data

**Confidence:** HIGH for the definitions and the ArchiMate 4 status. MEDIUM for the fit with instance-level data.

### 2.1 ArchiMate 4 is the current release

- The Open Group published ArchiMate 4 (C260) on 27 April 2026. It supersedes 3.2 [1][2].
- ArchiMate 4 has about 30% fewer concepts than 3.2: 42 instead of 60 [4], or "down to 40" [3].
- These elements are removed: "Business interaction, application interaction, technology interaction, constraint, contract, gap, and representation" [1].
- ArchiMate 4 has one generic "service, process, function, and event". These live in a Common Domain with Role, Collaboration, Path, Grouping and Location [1][7].
- "Business role has been replaced by a generic role element to which any internal active structure element can be assigned" [1].
- "The term layer has been replaced by the more generic term domain" [1].
- The replacements for the removed elements are specializations. A Contract is "a kind of Business Object". A Constraint is a special Requirement. A Gap is an Assessment or a Deliverable [4][6].
- These elements stay: Business Actor, Business Object, Product, Application Component, Application Interface, Capability, Value Stream, Requirement, Assessment, Goal, Outcome, Value, Driver, Stakeholder, Work Package and Deliverable [7].
- ArchiMate 4 keeps the customization mechanisms, profiles and specialization, in chapter 14 [5][6].

### 2.2 Tool support lags the standard

- The Open Group exchange format covers only ArchiMate 3.1 and 3.2 [18]. A converter author wrote on 14 December 2026: "There's no published exchange format for ArchiMate 4 yet" [57].
- Archi has an open feature request for ArchiMate 4, last updated in November 2026 [21].
- The Bizzdesign help page says: "It supports the ArchiMate 3.2 specification." [24] Bizzdesign plans conversion paths [4][58].
- One vendor claims ArchiMate 4 support, but it shipped before the publication date [59].

**Effect on CAI:** a mapping to ArchiMate elements must survive the change from 3.2 to 4. A mapping that uses only elements in both versions is stable. Business Actor, Business Object, Product, Requirement, Assessment, Work Package, Deliverable, Application Interface, Capability and Value Stream are in both versions.

### 2.3 Fit for instance-level business data

ArchiMate defines several draft types well:

| Draft type | ArchiMate definition | Fit |
| --- | --- | --- |
| Customer | Business Actor: "a business entity that is capable of performing behavior". It can be "specific individuals or organizations … or generic; e.g., 'customer'" [8] | Good, also for instances |
| CustomerProject | Work Package: "a series of actions identified and designed to achieve specific results within specified time and resource constraints". The specification calls it a "unique, 'one-off' process" [10] | Good, also for instances |
| Requirement | "a statement of need defining a property that applies to a specific system as described by the architecture" [9] | Good |
| Assessment | "the result of an analysis of the state of affairs of the enterprise with respect to some driver". The specification example is "Customers complain about the helpdesk" [9] | Good for feedback and fitness assessments |
| Deliverable | "a precisely-defined outcome of a work package" [10] | Good |
| ApplicationInterface | "a point of access where application services are made available" [61] | Good for the interface. The interface specification is a note that describes it |
| Contract | Removed in ArchiMate 4. Use a specialization of Business Object [4][5] | Good as a specialization |
| BusinessProcess | Merged into the generic Process in ArchiMate 4 [1] | Good as a specialization of Process |
| CustomerSegment | Business Role is "the responsibility for performing specific behavior" [8]. ArchiMate 4 replaces it with a generic Role [1] | Weak. A segment is a set of customers with a profile, not a responsibility |

ArchiMate fails as the only schema for this data for four reasons:

1. **No type-instance mechanism.** Gerben Wierda: "ArchiMate has no specific way to show if an element is an Instance or a Class … Mixing them is a prime source of sloppy models" [12]. He also calls ArchiMate "class/instance agnostic" [13]. An ontological analysis finds the same ambiguity in the business layer [14].
2. **Contradictory guidance.** Business Object models "types, not instances" [8]. Business Actor and Work Package allow instances [8][10]. Under option B, the graph mixes types and instances with no marker.
3. **Scope.** "Repositories die when they try to become master data systems for everything" [15]. A master data analysis says that "Customer 123" is an instance and that ArchiMate models the class [16].
4. **Purpose.** ArchiMate "was designed for communication among human users rather than for technical usage" [4].

CAI already handles scope: it links to the platforms where the detail lives [L1]. The typed core holds the instances that a stakeholder question needs. Thus CAI can use ArchiMate as a classification for those instances. It cannot take ArchiMate as its data model without changes.

---

## 3. Hybrid and alternative metamodels

**Confidence:** MEDIUM-HIGH. Primary sources agree. The ArchiMate 3.2 and 4 text on specialization was not readable (HTTP 401), so this section quotes 3.1.

### 3.1 What the specification says about specialization

- "Specialized elements inherit the properties of their generalized elements (including the relationships that are allowed for the element)" [11].
- Specialization keeps "the underlying precise definition of the concepts", and "analysis and visualization techniques developed for the ArchiMate language still apply" [11].
- "The name of the profile is the name of the specialization" [11]. One parent element can have more than one specialization [11].
- A practitioner who implements ArchiMate in RDF advises that "subclasses must add something new", which means at least one property that tells the subtype apart [35].

**Effect on CAI:** when a type declares one parent element, the relationships allowed for the parent apply to the type. CAI can check a catalog relation against the parents of its end types. This gives option C the consistency of option B.

### 3.2 How EA tools and frameworks do it

| Tool or framework | Native types | Link to ArchiMate |
| --- | --- | --- |
| Bizzdesign | ArchiMate elements plus profiles | Each specialization profile is "assignable to exactly one concept" [23]. A profile on the parent is available on the specialization [22] |
| Sparx Enterprise Architect | ArchiMate stereotypes plus custom stereotypes | A custom stereotype has a Generalize connector to one ArchiMate stereotype [25]. A community paper prefers tagged values on standard stereotypes, so that exchange keeps working [26] |
| Archi | ArchiMate elements plus specializations (since 4.9) | Each specialization is restricted to one concept type [19]. Since 5.9, the exchange file carries the name as a `specialization` property [20] |
| SAP LeanIX | 12 business-named fact sheet types in "purely conceptual" layers [27] | The meta model "does not enforce ArchiMate natively" [28]. An independent mapping finds exact matches only where the grain is the same, for example Business Capability to Capability [29] |
| Ardoq | Free component types per workspace [30] | ArchiMate templates exist. A community importer ignores properties [31] |
| TOGAF content metamodel | Business-named entities | Mapped onto ArchiMate elements, for example Organization Unit to Business Actor [32] |
| BIAN | Banking service domains | Service Domain maps to Capability, and a business area to Grouping [33] |

### 3.3 Interoperability

- The exchange format has "no predefined strategy to represent a specialized concept, stereotype, or profile". The guide suggests a property on the parent element [17].
- Archi follows that advice [20]. Thus a CAI export can write the parent element and keep the business type name as a `specialization` property. This works in Archi today, for ArchiMate 3.2.

### 3.4 ArchiMate as an ontology

- A 2014 paper turns ArchiMate concepts into OWL classes and relationships into object properties. A reasoner can then check "consistency and completeness" [34].
- A 2026 practitioner declares each business type as `rdfs:subClassOf` its ArchiMate parent and adds SHACL shapes. "Every query written against `BusinessActor` returns `Person` instances" [35]. The author has tested this only on synthetic models [35].

**Effect on CAI:** option C is the standard way to put business names on ArchiMate. CAI needs no OWL stack. It needs only one parent element per type and the relationship rules of the parents.

---

## 4. Typed knowledge graphs for LLM agents

**Confidence:** HIGH that a schema and definitions improve extraction. MEDIUM-HIGH that accuracy falls as the label set grows. LOW on framework names compared with business names, because no direct study exists.

### 4.1 A schema in the prompt helps

- On Text2KGBench, the same pipeline scored F1 0.31–0.39 with the ontology and 0.08–0.17 without it [36].
- Putting the ontology in the extraction prompt ("early grounding") worked better than free extraction followed by alignment ("late grounding") [37].
- Schema-constrained extraction found entities well (F1 74–84%) but triples badly (F1 4–40%). The choice of relation is the hard step [50].

### 4.2 Domain names beat generic upper-level names

- One study extracted facts from safety datasheets. A domain ontology scored F1 0.355 and a generic upper-level ontology scored 0.156. The authors say that domain concepts are "closer to document terminology". They recommend domain concepts first and a mapping to the upper-level ontology for interoperability [37]. The study uses one document and one annotator.
- For ArchiMate and OntoUML, LLM type prediction is "driven most strongly by the quality of natural language labels" of the elements. Examples from the organization's own repository gave +5 to +15 F1 [38].

**Effect on CAI:** a note says "customer follow-up" or "offer". It does not say "work package" or "business object". Business type labels are closer to the note text. This is the pattern of option C.

### 4.3 Label wording and definitions matter

- Human-written label definitions gave about 30% relative gain in zero-shot classification. F1 rose from 0.440 to about 0.53 [39].
- Annotation guidelines in the prompt gave an average gain of 13 F1 [40].
- Definitions also make results more stable across runs [41].
- Synonyms for the same label change zero-shot accuracy a lot [42][60].
- Zep says that it "selects the type from the description of the type, not from its name". It advises few, mutually exclusive types, each with a membership rule and positive and negative examples [47].
- A 2026 preprint found the opposite weight in other models: the label dominates, and a label that conflicts with its definition drops accuracy to 0.1357 [46].

**Effect on CAI:** the label must agree with the definition. A framework term with a different everyday meaning is a risk. "Work package" for a customer project and "Business object" for a contract are examples. The `propose_model_change` tool cannot set a type description today [L6]. That gap reduces accuracy.

### 4.4 The number of types matters

- LLMs did worse on fine relation sets (42 and 80 relations) than on coarse sets (17 and 29) [43].
- The gap between LLMs and small supervised models grows with the number of labels [44].
- A compact ontology kept 100% conformance. A larger manual ontology drifted to 89.4% on new text [45].
- GraphRAG treats `entity_types` as a hint. Type discovery gives a different list on each run [48]. Neo4j and LlamaIndex enforce the schema only through pruning flags [49].

**Effect on CAI:** the draft raises the type count from 13 to 22 and the relation count from 15 to 32. The domain-first classifier keeps the label set small at each step: the largest domain, processes, gets 7 types. Option B with all 42 ArchiMate 4 concepts as candidate types would give the classifier a large, abstract label set.

### 4.5 Standard business ontologies

- A schema.org-guided news graph used standard schema.org relations in only 64.2% of its triples [51].
- This research did not find benchmark evidence for gist or other enterprise upper ontologies as extraction schemas. See the limitations.

---

## 5. Domains and layers

**Confidence:** HIGH for the two-axis conclusion. MEDIUM for the claim that layer-only models are hard for business users, because the evidence is practitioner experience.

### 5.1 Two different axes

- In ArchiMate 3.x, the core framework is "a framework of nine cells used to classify elements". The specification adds: "Real-life architecture elements need not strictly be confined to one aspect or layer" [11].
- The ArchiMate authors call two readings of layers "misinterpretations": layers as abstraction levels, and layers as a strict chain where applications serve the business [4].
- TOGAF defines two terms. An *architecture domain* is one of Business, Data, Application and Technology. A *business domain* is "a grouping of coherent business functions and activities … over which meaningful responsibility can be taken" [56].
- The ArchiMate Grouping element can hold elements of different types. "Another useful application of grouping is for modeling domains" [11]. "Grouping does not work with derivation of relationships" [11].

Layers and aspects classify element **types**. Business domains group element **instances**. The two axes are orthogonal.

### 5.2 What practitioners do

- Lankhorst organizes capabilities, functions and processes "by business domains or high-level business capabilities", because people recognize them easily. He organizes technology by stack, because infrastructure "cuts across business or information domains" [52].
- NILUS calls a layer-first repository a mistake that "turns those questions into a scavenger hunt". It recommends a domain-led top level, with every object stored once [15].
- DDD maps onto ArchiMate as a chain across layers: subdomain to Capability, bounded context to Application Component [53].
- LeanIX layers "are conceptual, not technical". The business capability hierarchy structures the model [55].
- Archi fixes its model tree by layer. A business split must repeat under each layer folder [54].

### 5.3 ArchiMate 4 makes layers a poor partition

- ArchiMate 4 replaces the layer-aspect matrix with "a concentric layered hexagon diagram" [1].
- Process, Function, Event, Service and Role are in the Common Domain. They belong to no business, application or technology area [7]. Thus CAI rule 1 for domains ("Every entity type declares exactly one domain") cannot use ArchiMate 4 domains for these types without an arbitrary choice.

### 5.4 Terms collide

| Word | CAI meaning | ArchiMate 4 meaning | TOGAF meaning |
| --- | --- | --- | --- |
| domain | A business area with one folder tree and one hierarchy [L2] | A former layer, such as Business or Motivation [1] | Architecture domain or business domain [56] |
| layer | Core or working [L2] | The 3.x word for an ArchiMate 4 domain [1] | Not a key term |

### 5.5 Recommendation for domains

1. Keep domains as business areas. Do not replace them with ArchiMate layers or ArchiMate 4 domains.
2. Derive the ArchiMate area of each node from the element kind of its type. Call this derived facet the **element group**. Do not call it "layer" or "domain".
3. Use the element group as a filter, a viewpoint grouping and a check dimension. Do not use it for folders.
4. Keep the term "domain" in CAI. Add a terminology note in 03 that says how a CAI domain differs from an ArchiMate 4 domain.
5. Accept that one business domain holds elements of several element groups. For example, the markets domain holds `Customer` (business actor), `Contract` (business object) and `CustomerSegment` (role).
6. Keep the user's two technical domains, `data` and `systems`. They follow Lankhorst's advice to organize applications and data by information domain [52]. Do not split them by layer.

---

## 6. Decision matrix

Scores run from 1 (poor) to 5 (strong) for this use case. The weights reflect the product core: the user works from the review queue, and agents are first-class consumers [L1].

| Criterion | Weight | A: vault-defined types | B: ArchiMate elements as types | C: business types that specialize one element |
| --- | --- | --- | --- | --- |
| LLM extraction and classification accuracy | 3 | 4 | 2 | 5 |
| Review-queue clarity for business users | 3 | 4 | 2 | 5 |
| Consistency and interoperability with EA tools | 1 | 1 | 5 | 4 |
| Model evolution cost | 2 | 3 | 2 | 4 |
| Fit with D27 and the product-core principle | 2 | 5 | 1 | 4 |
| **Weighted total (out of 55)** | | **41** | **23** | **50** |
| Unweighted total (out of 25) | | 17 | 12 | 22 |

Reasons for the scores:

- **LLM accuracy.** A uses concrete labels, but without a parent element it has no shared definition discipline. B uses abstract labels that conflict with everyday meaning, such as "work package" for a customer project. Generic ontologies scored much lower in extraction [37]. C uses business labels with definitions, and the parent element is one more hint in the prompt [37][39][40].
- **Review-queue clarity.** The user thinks "in the company's entities, domains and relations, not in layers" [L1]. A and C show business labels. B shows "Business Object" where the user expects "Contract".
- **Interoperability.** B maps directly, but ArchiMate 4 has no exchange format or tool support yet [18][21][24]. C exports the parent element and a `specialization` property, as Archi 5.9 does [20]. A needs a manual mapping per type, as with LeanIX [29].
- **Evolution cost.** ArchiMate 4 removed Contract, Business Process and Business Role. Under B, three draft types need a new type and a retype of their nodes. Under C, only the parent of each type changes. Business names and node IDs stay. ArchiMate 4 uses specialization itself as its migration path [6]. Under A, every new type needs a new decision with no guidance.
- **Fit with D27.** A fits fully. B names ArchiMate in model files, views and tools, against D27 and the product core. C fits when the element-kind vocabulary is neutral and engine-owned, like the relation vocabulary. C scores 3 instead of 4 if the field names ArchiMate.

---

## 7. Recommendation for types

### 7.1 The rule

1. Name each type in the company's words. Use a noun that appears in the notes.
2. Give each type exactly one **element kind** from a neutral, engine-owned vocabulary. The vocabulary follows the ArchiMate 4 element set, without the name "ArchiMate".
3. Give each type a definition with a membership rule, positive examples and negative examples.
4. Give each type at least one property or relation that tells it apart from other types with the same element kind [35].
5. Check each catalog relation against the element kinds of its end types and its vocabulary term. Report a mismatch as a warning, not an error.
6. Let the element kind decide the element group (strategy, business, application, technology, motivation, implementation, common). Do not store the element group.

### 7.2 Why a vocabulary and not a free text field

The relation vocabulary is the precedent. Agents "pick the term first and the company name second, so catalogs stay small and consistent" [L2]. An element-kind vocabulary does the same for types:

- The classifier can use the element kind and the definition as hints.
- A check can test relation validity through the parent element [11].
- A later exporter can write the parent element and the type name as a `specialization` property [17][20].
- When the standard changes, as it did in April 2026, only the vocabulary table changes. The workspace keeps its type names.

### 7.3 Smaller alternative

If the product owner does not approve a new engine field, write the parent element in the type `description`, as the draft proposes [L6]. This needs no schema change. It gives no machine check and no export. It is a valid first step.

### 7.4 ArchiMate version

Map to elements that exist in ArchiMate 3.2 and 4. For `BusinessProcess`, record Process (ArchiMate 4), which is Business Process in 3.2. Name the vocabulary terms neutrally, so the version is not visible.

---

## 8. Implications for the nine-type draft

| # | Draft type | Draft parent | Recommendation | Element kind | Reason |
| --- | --- | --- | --- | --- | --- |
| T1 | Customer | Business Actor | **Keep** | actor | Business Actor allows a specific organization [8]. Unchanged in ArchiMate 4 [7] |
| T2 | CustomerSegment | Business Role | **Keep the name; change or confirm the parent (product owner)** | role (default) or grouping | Business Role is removed in ArchiMate 4. The generic Role is a responsibility, not a set [1][8]. Role keeps B1 (assignment) valid. Grouping fits a set better, but relationships do not derive through a grouping [11]. Confidence LOW |
| T3 | CustomerProject | Work Package | **Keep** | work package | Work Package is "one-off" and can model "complete projects" [10] |
| T4 | Requirement | Requirement | **Keep** | requirement | Keep `kind: requirement \| constraint`. ArchiMate 4 makes Constraint a specialization of Requirement [4][6] |
| T5 | Assessment | Assessment | **Keep; add a `kind` property and a sharper definition** | assessment | The specification example is customer feedback [9]. Use `kind: feedback \| fitness \| gap \| research`. The definition must name feedback, so that the label and the definition agree [46]. Do not add a separate feedback type yet. The type count matters [43][44] |
| T6 | Contract | Contract | **Keep the name; change the parent to Business Object** | business object | Contract is removed in ArchiMate 4 [1]. Use `kind: offer \| contract \| licence` and a `status`. This type has a distinguishing property, as rule 4 requires [35] |
| T7 | ApplicationInterface | Application Interface | **Keep** | interface | Unchanged [7]. The interface specification is a note that DESCRIBES the interface |
| T8 | BusinessProcess | Business Process | **Keep the name; change the parent to Process** | process | ArchiMate 4 merges Business Process into the generic Process [1]. The type name stays in business words. The earlier workspace proposal said "Do not add … Process" [L7]. The user must confirm |
| T9 | Deliverable | Deliverable | **Keep** | deliverable | Unchanged [7]. The methods put an artifact that is only produced in the processes domain [L8] |

Merges: none. Renames: none. Parent changes: T2, T6, T8.

Relations in the draft [L6]:

- B1 `CUSTOMER_IN_SEGMENT` (assignment) stays valid only if T2 keeps the parent Role. With Grouping, use aggregation from the segment to the customer, stored with `inverse: true`.
- B11 (aggregation, Product to Contract) and B15 (access, Process to Contract) stay valid with Business Object as the parent [8].
- B14 (realization, Process to Value Stream) stays valid with the generic Process.
- B2, B3, B9 and B16 use association. Keep them few. Each is a sign of a missing, more exact relation.
- The draft adds 17 relations to 15. Relation choice is the weak step for LLMs [50]. Add relations only when a stakeholder question needs them, as the method says [L8].

Existing types: `PortfolioEpic`, `ArtFeature`, `Story` and `CustomerProject` all have the element kind work package. Rule 4 is met, because each has its own realization chain or customer relation.

Definitions: write a definition with examples for all 22 types before the next classification run. Today only `Role` and `Story` have a description [L5]. The `propose_model_change` tool cannot set a description [L6]. A factual note in 05, or a small feature, can close that gap.

---

## 9. Blueprint statements that would change

No blueprint file was changed except one open question in 07. The table lists the proposed changes.

| # | Document and statement | Proposed change | Needs the product owner's OK |
| --- | --- | --- | --- |
| 1 | 00, Strategy: "The engine supplies the method, not a model, and does not name an external framework." | No change. The element-kind vocabulary is method, and it names no framework | No |
| 2 | 00, Principle 1: "The engine knows only entity, note and source nodes, a few engine relations, common columns and the state mechanism." | Add "and two neutral vocabularies, one for relations and one for element kinds" | **Yes** (00 is owned by the product owner) |
| 3 | 07, decision log D27: "No external framework is named in the product; the vocabulary is neutral" | Keep D27. Add a new decision that extends the neutral vocabulary to types. Do not edit D27 | **Yes** (a new decision) |
| 4 | 03, Entity types (approved) | Add an optional `kind` field per type with a term from the element-kind vocabulary, and a table of terms, like the relation vocabulary | **Yes** (approved requirement; Architecture owns 03, product owner decides with item 3) |
| 5 | 03, Relations and the relation vocabulary | Add one sentence: a catalog relation whose vocabulary term the element kinds of its ends do not allow is reported as a warning | **Yes** (with item 4) |
| 6 | 03, Terminology | Add "element kind" and "element group". Add a note that a CAI domain is a business area and not an ArchiMate 4 domain | No if items 4 and 5 are approved; it is then a factual update |
| 7 | 04, Design basis: "follow ArchiMate practice, but the platform never refers to ArchiMate in its model files, views or tools (D27)" | Keep the sentence. Add "Types declare a neutral element kind; relations declare a neutral vocabulary term" | **Yes** (with item 3) |
| 8 | 01, Model quality checks | Add "types without an element kind" and "relations whose term the element kinds do not allow" | **Yes** (with item 4) |
| 9 | `methods/modeling.md` | Add "Pick the element kind first. Pick the company type name second." Add the rule from section 7.1 | No (guidance, not blueprint) |
| 10 | 07, Open questions | Q16 added: element kinds for types, with this report as input | No (done) |

Option C without the vocabulary (section 7.3) needs no blueprint change. It needs only workspace edits.

---

## 10. Hook: implications_for_enterprise_model

```yaml
implications_for_enterprise_model:
  scope: "Customers, customer projects, requirements, assessments, contracts, interfaces, processes and enablement deliverables in the user's workspace"
  candidate_entities:
    - label: Customer
      description: "An external company that buys or uses a product of the company."
      suggested_archimate_type: BusinessActor
      confidence_score: 0.9
      assumptions: ["One node per company; the site lives on CustomerProject"]
    - label: CustomerSegment
      description: "A group of customers with the same profile and the same need."
      suggested_archimate_type: Role
      confidence_score: 0.4
      assumptions: ["ArchiMate 4 has no Business Role", "Grouping is the alternative"]
    - label: CustomerProject
      description: "A project that delivers and commissions a product at one customer site."
      suggested_archimate_type: WorkPackage
      confidence_score: 0.9
      assumptions: ["Project logs stay notes"]
    - label: Requirement
      description: "A statement of need that a product, application or feature must realize."
      suggested_archimate_type: Requirement
      confidence_score: 0.9
      assumptions: ["kind: requirement | constraint"]
    - label: Assessment
      description: "The result of an analysis, a review or a feedback round about the state of an element."
      suggested_archimate_type: Assessment
      confidence_score: 0.8
      assumptions: ["kind: feedback | fitness | gap | research"]
    - label: Contract
      description: "A draft or signed agreement, offer or licence between the company and another party."
      suggested_archimate_type: BusinessObject
      confidence_score: 0.85
      assumptions: ["ArchiMate 4 removed Contract", "kind: offer | contract | licence"]
    - label: ApplicationInterface
      description: "A point of access where an application gives its services to other systems or to people."
      suggested_archimate_type: ApplicationInterface
      confidence_score: 0.9
      assumptions: ["The specification document is a note"]
    - label: BusinessProcess
      description: "A sequence of business steps that gives a defined result."
      suggested_archimate_type: Process
      confidence_score: 0.8
      assumptions: ["Business Process in ArchiMate 3.2"]
    - label: Deliverable
      description: "A defined output of launch or enablement work, for example a deck, a training or a plan."
      suggested_archimate_type: Deliverable
      confidence_score: 0.85
      assumptions: []
  candidate_relationships:
    - source_candidate_ref: Customer
      target_candidate_ref: CustomerSegment
      relationship_type_hypothesis: "assignment if the segment is a Role; aggregation (inverse) if it is a Grouping"
      confidence_score: 0.5
      assumptions: ["Depends on the T2 decision"]
    - source_candidate_ref: Product
      target_candidate_ref: Contract
      relationship_type_hypothesis: aggregation
      confidence_score: 0.8
      assumptions: ["Business Object parent"]
    - source_candidate_ref: BusinessProcess
      target_candidate_ref: Contract
      relationship_type_hypothesis: access
      confidence_score: 0.8
      assumptions: []
    - source_candidate_ref: Assessment
      target_candidate_ref: Requirement
      relationship_type_hypothesis: influence
      confidence_score: 0.8
      assumptions: []
    - source_candidate_ref: ApplicationInterface
      target_candidate_ref: Application
      relationship_type_hypothesis: composition
      confidence_score: 0.9
      assumptions: []
  notes_for_modeler: >-
    Keep business type names. Record one element kind per type. Keep domains as
    business areas and derive the element group. Write a definition with
    examples for every type before the next classification run.
suggested_visualizations:
  - diagram_type: matrix
    scope: "Business domains (rows) against element groups (columns), with the type count per cell"
    key_nodes: ["strategy", "markets", "portfolio", "processes", "organization", "data", "systems"]
    key_edges: []
    priority: medium
    related_sections: ["5. Domains and layers"]
```

---

## Limitations and Caveats

- The Open Group site returned HTTP 401 for the ArchiMate 3.2 and 4 specification pages. The ArchiMate 4 facts come from the official change list [1], the co-author's article [4] and secondary analyses [5][6][7]. The specialization text comes from ArchiMate 3.1 [11].
- Sources disagree on the ArchiMate 4 domain names for application and technology elements ("Application" and "Technology", or "Digital" and "Physical") [6][7]. This does not change the recommendation.
- Sources disagree on whether a specialization may allow relationships that its parent does not allow [11][35]. This report assumes the strict reading.
- No study compares ArchiMate type names with business type names as LLM classification targets. Section 4 rests on nearby evidence. Several sources are 2026 preprints with small samples [37][45][46].
- The claim that layer-first models are hard for business users rests on practitioner experience, not measurement [15][52].
- This research did not test gist, schema.org or other enterprise upper ontologies as CAI type sets in depth.
- The report names no company, customer or product from the user's vault, because this repository must not hold employer data [L4].

---

## Methodology

This report was produced using a multi-agent deep research workflow:

1. **Planning:** the query was split into 4 research branches. The user approved the plan before the work started.
2. **Execution:** 4 parallel research agents did 18 search hops across 61 sources.
3. **Synthesis:** findings were merged. 9 conflicts were found. 6 were resolved, and 3 are reported as limitations.
4. **Quality Control:** self-critique found 1 gap: the ArchiMate 4 element list and tool support. 1 re-research cycle closed it partly.

**Confidence Rating Scale:**
- **HIGH** — 3+ independent sources agree, primary data available
- **MEDIUM** — 2 sources agree, or authoritative single source
- **LOW** — Single source, conflicting data, or inference-based

---

## Citation Appendix

All external sources accessed 2026-12-15.

[1] The Open Group. ArchiMate 4 Specification (C260), catalogue page and change list. https://publications.opengroup.org/standards/archimate/c260
[2] The Open Group. The Open Group Announces ArchiMate 4 Specification. https://www.opengroup.org/The-Open-Group-Announces-ArchiMate%C2%AE-4-Specification
[3] The Open Group Blog. Discussing the release of the ArchiMate 4 specification. https://blog.opengroup.org/2026/05/20/discussing-the-release-of-the-archimate-4-specification/
[4] Lankhorst, M. ArchiMate 4 changes. Bizzdesign. https://bizzdesign.com/blog/archimate-4-changes
[5] ArchiMate 4 and the cartography of complexity. https://4m4.it/longforms/archimate_4_and_the_cartography_of_complexity/
[6] Linked.Archi. ArchiMate 3.2 vs 4.0 guide. https://meta.linked.archi/docs/guide/archimate/archimate-3.2-vs-4.0/
[7] Linked.Archi. ArchiMate 4 taxonomy. https://meta.linked.archi/archimate4/tax/
[8] The Open Group. ArchiMate 3.1, chapter 8, Business Layer. https://pubs.opengroup.org/architecture/archimate31-doc/chap08.html
[9] The Open Group. ArchiMate 3.1, chapter 6, Motivation Elements. https://pubs.opengroup.org/architecture/archimate31-doc/chap06.html
[10] The Open Group. ArchiMate 3.0.1, chapter 13, Implementation and Migration. https://pubs.opengroup.org/architecture/archimate301-doc/chap13.html
[11] The Open Group. ArchiMate 3.1 Specification (PDF), §3.4, §4.5.1, §15. https://governance.foundation/assets/frameworks/togaf/i197%20-%20ArchiMate%20Specification.pdf
[12] Wierda, G. Modelling homogenous landscapes in ArchiMate: classes and instances. https://eavoices.com/2014/10/21/modelling-homogenous-landscapes-in-archimate-classes-and-instances/
[13] Open ArchiMate Forum. Class and instance thread. https://groups.google.com/g/open-archimate-forum/c/3IJGC2s_rd4
[14] An ontological analysis of service modeling at ArchiMate's business layer (2014). https://nemo.inf.ufes.br/wp-content/papercite-data/pdf/an_ontological_analysis_of_service_modeling_at_archimate_s_business_layer_2014.pdf
[15] NILUS. ArchiMate repository design for a 500-app landscape. https://www.nilus.be/blog/archimate_repository_design_how_to_structure_models_for_a_500_app_landscape/
[16] Hyperonomy. Managing master data with ArchiMate. https://hyperonomy.com/2017/01/22/re-managing-master-data-with-archimate/
[17] The Open Group. ArchiMate 3.1 Model Exchange File Format guide, §4.4. https://pubs.opengroup.org/architecture/archimate31-exchange-file-format-guide/
[18] The Open Group. ArchiMate Model Exchange File Format. https://www.opengroup.org/open-group-archimate-model-exchange-file-format
[19] Archi. Version history. https://www.archimatetool.com/version-history/
[20] Archi. Archi 5.9 released. https://www.archimatetool.com/blog/2026/04/14/archi-5-9-released/
[21] Archi. Issue 1280, ArchiMate 4 support. https://github.com/archimatetool/archi/issues/1280
[22] Bizzdesign. ArchiMate concept specializations. https://help.bizzdesign.com/articles/horizzon-help/archimate-concept-specializations
[23] Bizzdesign. Get started with the Metamodeler. https://help.bizzdesign.com/articles/horizzon-help/get-started-with-bizzdesign-s-metamodeler
[24] Bizzdesign. Modeling with the ArchiMate modeling language. https://help.bizzdesign.com/articles/horizzon-help/modeling-with-the-archimate-modeling-language
[25] Sparx Systems. Non-UML metatypes. https://sparxsystems.com/enterprise_architect_user_guide/17.2/modeling_frameworks/non-uml_metatypes.html
[26] Sparx Community. Extending the ArchiMate metamodel. https://community.sparxsystems.com/white-papers/1550-extendingarchimatemetamodel
[27] SAP. SAP LeanIX meta model. https://help.sap.com/docs/leanix/ea/meta-model?locale=fr-FR
[28] LeanIX. What is ArchiMate. https://www.leanix.net/en/wiki/ea/what-is-archimate
[29] Linked.Archi. LeanIX cross-mappings. https://meta.linked.archi/leanix/crossmappings/
[30] Ardoq. Manage component types and metamodel. https://help.ardoq.com/en/articles/44068-manage-component-types-and-metamodel
[31] Ardoq. XML import from Archi, Bizzdesign and Sparx. https://help.ardoq.com/en/articles/44009-xml-import-from-archi-bizzdesign-and-sparx
[32] Linked.Archi. TOGAF cross-mappings. https://meta.linked.archi/togaf/crossmappings/
[33] The Open Group Blog. Expressing the BIAN reference model in ArchiMate. https://blog.opengroup.org/2020/04/09/expressing-the-bian-reference-model-for-the-banking-industry-in-the-archimate-modeling-language/
[34] Transforming ArchiMate models to OWL (2014). https://doi.org/10.1007/978-3-642-54734-8_7
[35] Mendoza, A. ArchiMate 3.2 in RDF: profiles and specializations. https://albertodmendoza.net/2026/05/09/archimate-3-2-in-rdf-profiles-and-specializations/
[36] LMKG: ontology conditioning on Text2KGBench (AKBC 2026). https://doi.org/10.18653/2026.akbc-1.23
[37] Early and late grounding: domain and upper-level ontologies for KG extraction (CEUR Vol-4335). https://ceur-ws.org/Vol-4335/paper4.pdf
[38] LLM type prediction for ArchiMate and OntoUML (CAiSE 2026). https://model-engineering.info/publications/papers/CAiSE26-CR-Web.pdf
[39] Definitions Matter (Findings of EMNLP 2023). https://aclanthology.org/2023.findings-emnlp.267.pdf
[40] GoLLIE: annotation guidelines improve zero-shot information extraction. https://arxiv.org/html/2310.03668
[41] SLIMER: definitions and guidelines for zero-shot NER. https://arxiv.org/pdf/2407.01272
[42] Effect of synonym labels on zero-shot classification. https://arxiv.org/html/2305.14310v3
[43] LLM4RE: fine and coarse relation sets (COLING 2025). https://aclanthology.org/2025.coling-main.447.pdf
[44] LLMs are not good few-shot extractors with many labels. https://arxiv.org/html/2303.08559v2
[45] Manual and induced ontologies for LLM extraction. https://arxiv.org/pdf/2602.11886
[46] Labels override definitions in typed decision models. https://arxiv.org/abs/2610.02586
[47] Zep. Customizing graph structure. https://help.getzep.com/customizing-graph-structure
[48] Microsoft GraphRAG. Auto prompt tuning. https://microsoft.github.io/graphrag/prompt_tuning/auto_prompt_tuning/
[49] Neo4j. GraphRAG Python KG builder user guide. https://neo4j.com/docs/neo4j-graphrag-python/current/user%5Fguide%5Fkg%5Fbuilder.html
[50] Schema-constrained KG extraction evaluation (KaLLM 2026). https://aclanthology.org/2026.kallm-1.21.pdf
[51] Schema.org-guided knowledge graph from news (JDSE 2026 slides). https://jdse2026.github.io/slides/Oral_pres/12_SULAIMAN_schema.pdf
[52] Lankhorst, M. 6 ways to organize your architecture models. Modern Analyst. https://modernanalyst.com/Resources/Articles/tabid/115/ID/5246/6-Ways-to-Organize-Your-Architecture-Models.aspx
[53] NILUS. Domain-driven design and business capabilities in Sparx ArchiMate. https://www.nilus.be/blog/domain-driven-design-business-capabilities-sparx-archimate/
[54] Archi. Archi User Guide. https://www.archimatetool.com/downloads/archi/Archi%20User%20Guide.pdf
[55] SAP Learning. Understanding the SAP LeanIX meta model. https://learning.sap.com/courses/learning-to-use-sap-leanix-for-successful-enterprise-architecture/understanding-the-sap-leanix-meta-model_ca7862d4-8661-485d-b14b-738fb3da6cba
[56] The Open Group. TOGAF 9 glossary, Architecture Domain and Business Domain. https://www.opengroup.org/architecture/doc-review/protected-sanity/htmlclean/chap03.html
[57] Techieshelp. ArchiMate 4 converter. https://techieshelp.com/apps/archimate-4-converter
[58] Bizzdesign. Horizzon release notes 2026. https://help.bizzdesign.com/articles/horizzon-help/bizzdesign-horizzon-release-notes-2026
[59] Visual Paradigm. ArchiMate 4 support. https://updates.visual-paradigm.com/releases/visual-paradigm-archimate-4-support/
[60] Jina AI. Rephrased labels improve zero-shot text classification. https://jina.ai/news/rephrased-labels-improve-zero-shot-text-classification-30/
[61] Sparx Systems. ArchiMate model domain guide (PDF), Application Interface. https://sparxsystems.com/resources/user-guides/17.0/large-print/model-domains/languages/archimate.pdf

Local sources:

[L1] `blueprint/00-product-core.md`
[L2] `blueprint/03-domain-data.md`
[L3] `blueprint/04-architecture.md`
[L4] `blueprint/07-roadmap.md`
[L5] The user's workspace model: `model/types.yaml`, `model/domains.yaml`, `model/relations.yaml` (outside this repository)
[L6] The model-additions draft for the edge review queue (outside this repository)
[L7] The workspace reorganization proposal, `model/proposals/reorganization.md` (outside this repository)
[L8] `methods/modeling.md`

---

## Research Metadata

- **Research Engine:** deep-research skill v1.0.0
- **Sub-Agents Spawned:** 5 (4 branches, 1 gap fill)
- **Total Search Queries:** about 30
- **Total Pages Fetched:** about 15
- **Re-Research Cycles:** 1
- **Conflicts Detected:** 9
- **Conflicts Resolved:** 6
