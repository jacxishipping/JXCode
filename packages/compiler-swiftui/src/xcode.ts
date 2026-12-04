export interface SwiftPackage { url: string; minVersion: string; product: string; label: string }
/** A minimal Xcode 16 project: one app target whose App/ folder is synchronized (no per-file entries to maintain), plus any Swift packages. */
export function pbxproj(name: string, bundleId: string, display: string, packages: SwiftPackage[] = [], plist: Record<string, string> = {}, entitlements = "", version = { marketing: "1.0", build: 1 }): string {
  const id = (n: number) => `A1${n.toString(16).toUpperCase().padStart(22, "0")}`;
  const [MAIN, PRODUCTS, APPDIR, PRODUCT, TARGET, PROJECT, FRAMEWORKS, SOURCES, RESOURCES, PDEBUG, PRELEASE, TDEBUG, TRELEASE, PLIST, TLIST] = Array.from({ length: 15 }, (_v, i) => id(i + 1));
  const q = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  const projectSettings = (debug: boolean) => `ALWAYS_SEARCH_USER_PATHS = NO;
				CLANG_ENABLE_MODULES = YES;
				CLANG_ENABLE_OBJC_ARC = YES;
				COPY_PHASE_STRIP = NO;
				DEBUG_INFORMATION_FORMAT = ${debug ? "dwarf" : '"dwarf-with-dsym"'};
				ENABLE_STRICT_OBJC_MSGSEND = YES;
				ENABLE_USER_SCRIPT_SANDBOXING = YES;
				GCC_C_LANGUAGE_STANDARD = gnu17;
				IPHONEOS_DEPLOYMENT_TARGET = 17.0;
				${debug ? "ONLY_ACTIVE_ARCH = YES;\n				ENABLE_TESTABILITY = YES;\n				SWIFT_ACTIVE_COMPILATION_CONDITIONS = \"DEBUG $(inherited)\";\n				SWIFT_OPTIMIZATION_LEVEL = \"-Onone\";" : "SWIFT_COMPILATION_MODE = wholemodule;\n				VALIDATE_PRODUCT = YES;"}
				SDKROOT = iphoneos;`;
  const targetSettings = `ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon;
				ASSETCATALOG_COMPILER_GLOBAL_ACCENT_COLOR_NAME = AccentColor;
				CODE_SIGN_STYLE = Automatic;${entitlements ? `\n				CODE_SIGN_ENTITLEMENTS = ${q(entitlements)};` : ""}
				CURRENT_PROJECT_VERSION = ${version.build};
				GENERATE_INFOPLIST_FILE = YES;
				INFOPLIST_FILE = Info.plist;
				INFOPLIST_KEY_CFBundleDisplayName = ${q(display)};${Object.entries(plist).map(([k, v]) => `\n				INFOPLIST_KEY_${k} = ${q(v)};`).join("")}
				INFOPLIST_KEY_UIApplicationSceneManifest_Generation = YES;
				INFOPLIST_KEY_UIApplicationSupportsIndirectInputEvents = YES;
				INFOPLIST_KEY_UILaunchScreen_Generation = YES;
				INFOPLIST_KEY_UISupportedInterfaceOrientations_iPad = "UIInterfaceOrientationPortrait UIInterfaceOrientationPortraitUpsideDown UIInterfaceOrientationLandscapeLeft UIInterfaceOrientationLandscapeRight";
				INFOPLIST_KEY_UISupportedInterfaceOrientations_iPhone = "UIInterfaceOrientationPortrait UIInterfaceOrientationLandscapeLeft UIInterfaceOrientationLandscapeRight";
				LD_RUNPATH_SEARCH_PATHS = (
					"$(inherited)",
					"@executable_path/Frameworks",
				);
				MARKETING_VERSION = ${version.marketing};
				PRODUCT_BUNDLE_IDENTIFIER = ${bundleId};
				PRODUCT_NAME = "$(TARGET_NAME)";
				SWIFT_EMIT_LOC_STRINGS = YES;
				SWIFT_VERSION = 5.0;
				TARGETED_DEVICE_FAMILY = "1,2";`;
  const pk = packages.map((x, i) => ({ ...x, ref: id(0x100 + i * 3), prod: id(0x101 + i * 3), file: id(0x102 + i * 3) }));
  const phase = (pid: string, isa: string, label: string, files: string[] = []) => `		${pid} /* ${label} */ = {
			isa = ${isa};
			buildActionMask = 2147483647;
			files = (
${files.map((f) => `				${f},\n`).join("")}			);
			runOnlyForDeploymentPostprocessing = 0;
		};`;
  const conf = (cid: string, cname: string, settings: string) => `		${cid} /* ${cname} */ = {
			isa = XCBuildConfiguration;
			buildSettings = {
				${settings}
			};
			name = ${cname};
		};`;
  return `// !$*UTF8*$!
{
	archiveVersion = 1;
	classes = {
	};
	objectVersion = 77;
	objects = {

${pk.length ? `/* Begin PBXBuildFile section */
${pk.map((x) => `		${x.file} /* ${x.product} in Frameworks */ = {isa = PBXBuildFile; productRef = ${x.prod} /* ${x.product} */; };`).join("\n")}
/* End PBXBuildFile section */

` : ""}/* Begin PBXFileReference section */
		${PRODUCT} /* ${name}.app */ = {isa = PBXFileReference; explicitFileType = wrapper.application; includeInIndex = 0; path = ${q(`${name}.app`)}; sourceTree = BUILT_PRODUCTS_DIR; };
/* End PBXFileReference section */

/* Begin PBXFileSystemSynchronizedRootGroup section */
		${APPDIR} /* App */ = {
			isa = PBXFileSystemSynchronizedRootGroup;
			path = App;
			sourceTree = "<group>";
		};
/* End PBXFileSystemSynchronizedRootGroup section */

/* Begin PBXFrameworksBuildPhase section */
${phase(FRAMEWORKS!, "PBXFrameworksBuildPhase", "Frameworks", pk.map((x) => `${x.file} /* ${x.product} in Frameworks */`))}
/* End PBXFrameworksBuildPhase section */

/* Begin PBXGroup section */
		${MAIN} = {
			isa = PBXGroup;
			children = (
				${APPDIR} /* App */,
				${PRODUCTS} /* Products */,
			);
			sourceTree = "<group>";
		};
		${PRODUCTS} /* Products */ = {
			isa = PBXGroup;
			children = (
				${PRODUCT} /* ${name}.app */,
			);
			name = Products;
			sourceTree = "<group>";
		};
/* End PBXGroup section */

/* Begin PBXNativeTarget section */
		${TARGET} /* ${name} */ = {
			isa = PBXNativeTarget;
			buildConfigurationList = ${TLIST} /* Build configuration list for PBXNativeTarget "${name}" */;
			buildPhases = (
				${SOURCES} /* Sources */,
				${FRAMEWORKS} /* Frameworks */,
				${RESOURCES} /* Resources */,
			);
			buildRules = (
			);
			dependencies = (
			);
			fileSystemSynchronizedGroups = (
				${APPDIR} /* App */,
			);
			name = ${q(name)};
			packageProductDependencies = (
${pk.map((x) => `				${x.prod} /* ${x.product} */,\n`).join("")}			);
			productName = ${q(name)};
			productReference = ${PRODUCT} /* ${name}.app */;
			productType = "com.apple.product-type.application";
		};
/* End PBXNativeTarget section */

/* Begin PBXProject section */
		${PROJECT} /* Project object */ = {
			isa = PBXProject;
			attributes = {
				BuildIndependentTargetsInParallel = 1;
				LastSwiftUpdateCheck = 1600;
				LastUpgradeCheck = 1600;
				TargetAttributes = {
					${TARGET} = {
						CreatedOnToolsVersion = 16.0;
					};
				};
			};
			buildConfigurationList = ${PLIST} /* Build configuration list for PBXProject "${name}" */;
			developmentRegion = en;
			hasScannedForEncodings = 0;
			knownRegions = (
				en,
				Base,
			);
			mainGroup = ${MAIN};
			minimizedProjectReferenceProxies = 1;${pk.length ? `
			packageReferences = (
${pk.map((x) => `				${x.ref} /* XCRemoteSwiftPackageReference ${q(x.label)} */,`).join("\n")}
			);` : ""}
			preferredProjectObjectVersion = 77;
			productRefGroup = ${PRODUCTS} /* Products */;
			projectDirPath = "";
			projectRoot = "";
			targets = (
				${TARGET} /* ${name} */,
			);
		};
/* End PBXProject section */

/* Begin PBXResourcesBuildPhase section */
${phase(RESOURCES!, "PBXResourcesBuildPhase", "Resources")}
/* End PBXResourcesBuildPhase section */

/* Begin PBXSourcesBuildPhase section */
${phase(SOURCES!, "PBXSourcesBuildPhase", "Sources")}
/* End PBXSourcesBuildPhase section */

/* Begin XCBuildConfiguration section */
${conf(PDEBUG!, "Debug", projectSettings(true))}
${conf(PRELEASE!, "Release", projectSettings(false))}
${conf(TDEBUG!, "Debug", targetSettings)}
${conf(TRELEASE!, "Release", targetSettings)}
/* End XCBuildConfiguration section */

/* Begin XCConfigurationList section */
		${PLIST} /* Build configuration list for PBXProject "${name}" */ = {
			isa = XCConfigurationList;
			buildConfigurations = (
				${PDEBUG} /* Debug */,
				${PRELEASE} /* Release */,
			);
			defaultConfigurationIsVisible = 0;
			defaultConfigurationName = Release;
		};
		${TLIST} /* Build configuration list for PBXNativeTarget "${name}" */ = {
			isa = XCConfigurationList;
			buildConfigurations = (
				${TDEBUG} /* Debug */,
				${TRELEASE} /* Release */,
			);
			defaultConfigurationIsVisible = 0;
			defaultConfigurationName = Release;
		};
/* End XCConfigurationList section */${pk.length ? `

/* Begin XCRemoteSwiftPackageReference section */
${pk.map((x) => `		${x.ref} /* XCRemoteSwiftPackageReference ${q(x.label)} */ = {
			isa = XCRemoteSwiftPackageReference;
			repositoryURL = ${q(x.url)};
			requirement = {
				kind = upToNextMajorVersion;
				minimumVersion = ${x.minVersion};
			};
		};`).join("\n")}
/* End XCRemoteSwiftPackageReference section */

/* Begin XCSwiftPackageProductDependency section */
${pk.map((x) => `		${x.prod} /* ${x.product} */ = {
			isa = XCSwiftPackageProductDependency;
			package = ${x.ref} /* XCRemoteSwiftPackageReference ${q(x.label)} */;
			productName = ${q(x.product)};
		};`).join("\n")}
/* End XCSwiftPackageProductDependency section */` : ""}
	};
	rootObject = ${PROJECT} /* Project object */;
}
`;
}
