# Molecule Studio

[Molecule Studio](https://model.chemvault.science/) is ChemVault’s web workspace for drawing, importing, inspecting and exporting structures.

- For a structure from a knowledge entry, [Molecular Workbench](https://chemvault.science/workbench) supports 3D measurements, annotations and notes. It accepts compatible V2000 MOL and SDF files up to 2 MiB.
- To work with a local calculation engine, see [ChemVault Molecular Model (Windows)](https://download.chemvault.science/apps/chemvault-molecular-model/). Projects and calculation records stay on the PC.
- Transfer a structure manually with a compatible MOL or SDF file. It carries atoms, bonds and coordinates. SDF can also carry data fields. Export a .cvault backup from Workbench or [My Vault](https://chemvault.science/vault) to keep notes, measurements, selections and annotations.
- [My Molecules](https://model.chemvault.science/molecules/) is independent of My Vault. Signing in does not synchronize local workspaces or upload notes to Files.

This README describes the website, Windows desktop app, and Apple app feature scope. It does not document internal implementation details.

## Website

The web version provides the Molecule Studio workspace at:

```text
https://model.chemvault.science/molecule/
```

Main website capabilities:

- Search compounds by English name, supported Chinese name, synonym or PubChem CID. Type to see suggestions on this device, then select one or press Enter to load from PubChem. A spelling suggestion or ambiguous name requires confirmation.
- Open [caffeine by public CID](https://model.chemvault.science/molecule/?mode=search&cid=2519) and choose **Edit SMILES**. The draft stays local until **Load SMILES** requests new coordinates and properties. Download the edited result from Export.
- Load common example molecules such as water, ethanol, benzene, caffeine, aspirin, paracetamol, ibuprofen, and glucose.
- Enter or paste SMILES and generate a 3D structure for inspection.
- Draw basic 2D molecular structures, choose elements from a periodic table, and generate molecule input from the sketch.
- Open MOL, SDF, XYZ, PDB and CIF coordinates locally, up to 8 MiB per file. Drawing and editing SMILES stay local until submission.
- Loading an SMI, SMILES or TXT file sends the first token on the first nonempty line for online 3D generation and properties. PubChem searches and PDB ID lookups also need an online service.
- Load PDB structures by four-character PDB ID.
- Inspect molecule identifiers, formula, molecular weight, exact mass, LogP, TPSA, hydrogen-bond counts, rotatable bonds, rings, formal charge, SMILES, InChI, and InChIKey.
- View molecules in 3D with ball-and-stick, stick, sphere, line, surface, space-filling, and PDB cartoon modes where appropriate.
- Toggle hydrogens, atom labels, background color, and viewer reset.
- Export coordinates in their original format, the current editor text as SMILES, or the current viewer image as PNG. Download the result before leaving the page.
- Use ChemVault account entry points for Profile, My Molecules, Settings, sign-in, and account creation.

The web version includes an approximate electrostatic standard for loaded 3D structures. It is labeled as an approximate browser-side model and reports estimated partial charges, dipole vector, charge separation, and related warnings.

## Windows Desktop App

ChemVault Molecular Model (Windows) provides the Molecule Studio workspace with local calculation engines. The Windows application, shortcuts and package filenames use the shorter name ChemVault Model. The [current Windows beta](https://github.com/Eddy-ZM/ChemVault-Model/releases/latest) offers unsigned x64 Setup and Portable packages with SHA-256 checksums.

Desktop app title:

```text
ChemVault Model
```

Desktop user experience:

- Opens as a standalone Windows application.
- Starts with the Molecule Studio welcome screen.
- Uses a desktop-size, resizable window suitable for 1280 x 800 and larger displays.
- Preserves the website layout, navigation, controls, visual style, 2D input workflows, file upload, WebGL/3Dmol rendering, and export behavior.

### Professional Quantum Calculation

The Windows desktop app adds a professional calculation workspace for users who want local or user-licensed quantum engines.

Supported calculation paths:

- xTB GFN2 local semiempirical screening.
- Managed or existing PySCF DFT/HF setup for local open-source calculations.
- External Gaussian port for a locally installed, properly licensed Gaussian executable.
- External ORCA port for a locally installed, properly licensed ORCA executable.

The app does not ship commercial engines. Users connect their own licensed installations.

Professional workflow features:

- Engine readiness check before calculation.
- Structure, charge, spin, electron-count, fragment, hydrogen, and geometry preflight checks.
- XYZ standardization before calculation.
- Calculation progress overlay with live stage, elapsed time, progress estimate, and real engine output tail.
- Cancellable desktop calculations.
- Local calculation queue for running multiple calculations in sequence.
- Queue recovery that marks interrupted desktop tasks clearly after restart.
- Optional xTB screening followed by Gaussian refinement.
- Local ChemVault project workspace that groups repeated calculations by molecule.
- Result comparison table across current and recent calculations.
- 3D viewer quantum overlay for parsed partial charges and dipole summary.
- Local history visible in the Windows workspace and its My Molecules view.
- Engine diagnostics for configured local and external engines.
- Error review and repair suggestions for common Gaussian failures.
- Reproducible run manifests with app build, engine version, calculation settings, resource settings, and SHA-256 provenance values.
- Result completeness scoring that describes parsed output coverage without presenting it as a scientific accuracy score.

### Gaussian Bridge

Gaussian bridge features:

- Save Gaussian executable path, method, basis set, and route options.
- Auto-detect Gaussian where possible.
- Preview the generated Gaussian input.
- Export current GJF before running.
- Apply Gaussian route templates for single point, optimization, frequency, Opt+Freq, TD-DFT, NMR, solvent, transition-state search, IRC, stability, frontier orbital output, and NBO where supported by the local installation.
- Parse Gaussian energy, dipole, Mulliken or natural population charges, HOMO/LUMO values, gap, frequency summary, thermochemistry, TD-DFT excited states, NMR shielding, and optimized geometry when present in the output.
- Export native Gaussian files as a suite: GJF, TXT, CHK when available, FCHK, CUBE, and optimized XYZ.
- Generate FCHK through the local Gaussian `formchk` tool when available.
- Generate CUBE files through the local Gaussian `cubegen` tool when available.
- Open generated bridge files in GaussView when installed.

### Calculation Exports

Completed calculation exports include:

- HTML report.
- Excel workbook.
- Word document.
- PDF report with ChemVault footer and page numbers.
- Plain-text engine log.
- Optimized XYZ when available.
- Gaussian suite ZIP for Gaussian-native follow-up work.
- Local ChemVault project JSON bundle.
- JSON run manifest for reproducing and auditing each completed desktop calculation.

Report exports include document properties and ChemVault copyright metadata.

### Data Handling

- Desktop quantum calculations run through engines installed on the user's computer.
- Locally opened structure files remain local unless the user starts a cloud-backed property, 3D-generation, PubChem, or PDB operation.
- Web search, database lookup, property calculation, and 3D generation use ChemVault web services.
- Optional product diagnostics are disabled by default and exclude structures, search terms, file paths, logs, and account identity.

## Apple App

The Apple app is a native SwiftUI multi-platform app for iOS, iPadOS, and macOS. It is not a WebView wrapper.

Supported Apple app platforms:

- iOS 17+
- iPadOS 17+
- macOS 14+

Apple app capabilities:

- Molecule search by name or CID.
- SMILES input.
- Basic native drawing.
- PDB loading.
- Native 3D molecule viewing.
- Local molecule library.
- Account and permission display.
- Local or cloud quantum result display where available.

High-precision Gaussian bridge workflows are Windows desktop app features. The Apple app does not require Gaussian, ORCA, PySCF, or xTB integration for this project stage.
