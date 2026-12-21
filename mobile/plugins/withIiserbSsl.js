const { withDangerousMod, withMainApplication, withAndroidManifest } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const withIiserbSsl = (config) => {
  // 1. Configure AndroidManifest.xml
  config = withAndroidManifest(config, (config) => {
    const mainApplication = config.modResults.manifest.application[0];
    // Certificate trust and cleartext policy are governed entirely by network_security_config.xml.
    mainApplication.$['android:networkSecurityConfig'] = '@xml/network_security_config';
    // Remove the legacy blanket usesCleartextTraffic if present.
    delete mainApplication.$['android:usesCleartextTraffic'];
    return config;
  });

  // 2. Modify MainApplication.kt
  config = withMainApplication(config, (config) => {
    let contents = config.modResults.contents;
    
    // Add import if not present
    if (!contents.includes('import com.facebook.react.modules.network.OkHttpClientProvider')) {
      contents = contents.replace(
        'import expo.modules.ApplicationLifecycleDispatcher',
        'import com.facebook.react.modules.network.OkHttpClientProvider\nimport expo.modules.ApplicationLifecycleDispatcher'
      );
    }

    // Add OkHttpClientProvider.setOkHttpClientFactory if not present
    if (!contents.includes('OkHttpClientProvider.setOkHttpClientFactory')) {
      contents = contents.replace(
        'super.onCreate()',
        'super.onCreate()\n    // Raise the per-host request limit used by portal syncs\n    OkHttpClientProvider.setOkHttpClientFactory(IiserbOkHttpClientFactory())'
      );
    }

    config.modResults.contents = contents;
    return config;
  });

  // 3. Write IiserbOkHttpClientFactory.kt and network_security_config.xml
  config = withDangerousMod(config, [
    'android',
    async (config) => {
      const projectRoot = config.modRequest.projectRoot;
      const androidAppDir = path.join(projectRoot, 'android', 'app', 'src', 'main');

      // Ensure res/xml directory exists
      const resXmlDir = path.join(androidAppDir, 'res', 'xml');
      if (!fs.existsSync(resXmlDir)) {
        fs.mkdirSync(resXmlDir, { recursive: true });
      }

      // shiksha.iiserb.ac.in and acad.iiserb.ac.in omit this public Sectigo intermediate from their TLS
      // handshake, and Android does not download missing ones. Bundling it lets standard certificate and
      // hostname checks succeed, for both app requests and the Portal WebView.
      const resRawDir = path.join(androidAppDir, 'res', 'raw');
      fs.mkdirSync(resRawDir, { recursive: true });
      fs.copyFileSync(
        path.join(__dirname, 'certs', 'sectigo_dv_r36.crt'),
        path.join(resRawDir, 'sectigo_dv_r36.crt')
      );

      // - Cleartext is disabled everywhere
      // - *.iiserb.ac.in additionally trusts the bundled intermediate and CAs the user installed
      //   (needed if a campus or VPN firewall inspects TLS)
      const networkSecurityConfigContent = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="false">
        <trust-anchors>
            <certificates src="system" />
        </trust-anchors>
    </base-config>
    <domain-config cleartextTrafficPermitted="false">
        <domain includeSubdomains="true">iiserb.ac.in</domain>
        <trust-anchors>
            <certificates src="system" />
            <certificates src="user" />
            <certificates src="@raw/sectigo_dv_r36" />
        </trust-anchors>
    </domain-config>
    <debug-overrides>
        <trust-anchors>
            <certificates src="user" />
        </trust-anchors>
    </debug-overrides>
</network-security-config>
`;
      fs.writeFileSync(path.join(resXmlDir, 'network_security_config.xml'), networkSecurityConfigContent);

      // --- DEBUG-ONLY network_security_config.xml ---
      // Android's android:networkSecurityConfig overrides debug/AndroidManifest.xml's usesCleartextTraffic="true".
      // Provide a debug variant overlay so Metro (http://localhost:8081 / LAN IP) works in dev builds
      // without weakening release builds.
      const debugResXmlDir = path.join(projectRoot, 'android', 'app', 'src', 'debug', 'res', 'xml');
      if (!fs.existsSync(debugResXmlDir)) {
        fs.mkdirSync(debugResXmlDir, { recursive: true });
      }
      const debugNetworkSecurityConfigContent = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="true">
        <trust-anchors>
            <certificates src="system" />
            <certificates src="user" />
            <certificates src="@raw/sectigo_dv_r36" />
        </trust-anchors>
    </base-config>
</network-security-config>
`;
      fs.writeFileSync(path.join(debugResXmlDir, 'network_security_config.xml'), debugNetworkSecurityConfigContent);

      // Package directory
      const packageDir = path.join(androidAppDir, 'java', 'com', 'iiserb', 'project_s');
      if (!fs.existsSync(packageDir)) {
        fs.mkdirSync(packageDir, { recursive: true });
      }

      const factoryContent = `package com.iiserb.project_s

import com.facebook.react.modules.network.OkHttpClientFactory
import com.facebook.react.modules.network.OkHttpClientProvider
import java.util.concurrent.TimeUnit
import okhttp3.ConnectionPool
import okhttp3.Dispatcher
import okhttp3.OkHttpClient

/**
 * Tunes React Native's HTTP client for portal syncs. Certificate and hostname checks are left at
 * the platform defaults, configured by network_security_config.xml.
 */
class IiserbOkHttpClientFactory : OkHttpClientFactory {

  override fun createNewNetworkModuleClient(): OkHttpClient =
    OkHttpClientProvider.createClientBuilder()
      // OkHttp allows 5 requests per host by default. Match HttpPortalClient.MAX_CONCURRENT_REQUESTS
      // so requests released by the JS queue are not queued a second time here.
      .dispatcher(Dispatcher().apply { maxRequestsPerHost = 8 })
      .connectionPool(ConnectionPool(8, 5, TimeUnit.MINUTES))
      .build()
}
`;
      fs.writeFileSync(path.join(packageDir, 'IiserbOkHttpClientFactory.kt'), factoryContent);

      return config;
    },
  ]);

  return config;
};

module.exports = withIiserbSsl;
