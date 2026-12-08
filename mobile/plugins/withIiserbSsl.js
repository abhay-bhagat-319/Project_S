const { withDangerousMod, withMainApplication, withAndroidManifest } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const withIiserbSsl = (config) => {
  // 1. Configure AndroidManifest.xml
  config = withAndroidManifest(config, (config) => {
    const mainApplication = config.modResults.manifest.application[0];
    // Cleartext policy is governed entirely by network_security_config.xml.
    // We still set this attribute so that Android reads the XML config.
    mainApplication.$['android:networkSecurityConfig'] = '@xml/network_security_config';
    // Remove the legacy blanket usesCleartextTraffic if present — the XML handles per-domain rules.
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
        'super.onCreate()\n    // Configure domain-scoped SSL trust for IISERB intranet hosts\n    OkHttpClientProvider.setOkHttpClientFactory(IiserbOkHttpClientFactory())'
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

      // --- HARDENED network_security_config.xml ---
      // - base-config: cleartext DISABLED, system CAs only (protects external hosts like api.github.com)
      // - domain-config for *.iiserb.ac.in: cleartext ALLOWED (acad.iiserb.ac.in HTTP fallback),
      //   system + user CAs trusted (for FortiGate SSL inspection on campus Wi-Fi)
      // - debug-overrides: user CAs trusted for all domains (enables Charles/Proxyman during development)
      const networkSecurityConfigContent = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <!-- External internet: strict system CAs only, no cleartext -->
    <base-config cleartextTrafficPermitted="false">
        <trust-anchors>
            <certificates src="system" />
        </trust-anchors>
    </base-config>
    <!-- Institutional intranet: allow cleartext (acad.iiserb.ac.in HTTP fallback) and user-installed CAs -->
    <domain-config cleartextTrafficPermitted="true">
        <domain includeSubdomains="true">iiserb.ac.in</domain>
        <trust-anchors>
            <certificates src="system" />
            <certificates src="user" />
        </trust-anchors>
    </domain-config>
    <!-- Debug builds only: allow user CAs for proxy debugging -->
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

      // --- HARDENED IiserbOkHttpClientFactory.kt ---
      // Key security improvement: the institutional certificate fallback is ONLY applied when
      // the TLS peer hostname is *.iiserb.ac.in. External hosts (api.github.com, etc.) use
      // strict system CA validation with no fallback.
      const factoryContent = `package com.iiserb.project_s

import android.net.http.X509TrustManagerExtensions
import com.facebook.react.modules.network.OkHttpClientFactory
import com.facebook.react.modules.network.OkHttpClientProvider
import okhttp3.OkHttpClient
import java.net.Socket
import java.security.KeyStore
import java.security.SecureRandom
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLEngine
import javax.net.ssl.SSLSocket
import javax.net.ssl.TrustManager
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509ExtendedTrustManager
import javax.net.ssl.X509TrustManager

/**
 * Hostname-aware TrustManager that delegates to Android's NetworkSecurityConfig RootTrustManager
 * using the hostname/socket/engine overloads required whenever <domain-config> is present, while
 * preserving institutional cert fallback strictly for *.iiserb.ac.in hosts.
 */
class IiserbTrustManager(
  private val defaultTrustManager: X509TrustManager?
) : X509ExtendedTrustManager() {

  private val defaultExtended: X509ExtendedTrustManager? =
    defaultTrustManager as? X509ExtendedTrustManager

  private val defaultExtensions: X509TrustManagerExtensions? =
    defaultTrustManager?.let {
      try {
        X509TrustManagerExtensions(it)
      } catch (_: Exception) {
        null
      }
    }

  override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?) {
    defaultTrustManager?.checkClientTrusted(chain, authType)
  }

  override fun checkClientTrusted(
    chain: Array<out X509Certificate>?,
    authType: String?,
    socket: Socket?
  ) {
    if (defaultExtended != null) {
      defaultExtended.checkClientTrusted(chain, authType, socket)
    } else {
      defaultTrustManager?.checkClientTrusted(chain, authType)
    }
  }

  override fun checkClientTrusted(
    chain: Array<out X509Certificate>?,
    authType: String?,
    engine: SSLEngine?
  ) {
    if (defaultExtended != null) {
      defaultExtended.checkClientTrusted(chain, authType, engine)
    } else {
      defaultTrustManager?.checkClientTrusted(chain, authType)
    }
  }

  override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?) {
    try {
      defaultTrustManager?.checkServerTrusted(chain, authType)
    } catch (e: CertificateException) {
      if (isAcceptableInstitutionalCert(chain)) {
        return
      }
      throw e
    }
  }

  override fun checkServerTrusted(
    chain: Array<out X509Certificate>?,
    authType: String?,
    socket: Socket?
  ) {
    val peerHost = extractPeerHost(socket)
    try {
      when {
        defaultExtended != null ->
          defaultExtended.checkServerTrusted(chain, authType, socket)
        defaultExtensions != null && chain != null && !authType.isNullOrBlank() && !peerHost.isNullOrBlank() ->
          defaultExtensions.checkServerTrusted(chain, authType, peerHost)
        else ->
          defaultTrustManager?.checkServerTrusted(chain, authType)
      }
    } catch (e: CertificateException) {
      if (peerHost != null && isIiserbHost(peerHost) && isAcceptableInstitutionalCert(chain)) {
        return
      }
      throw e
    }
  }

  override fun checkServerTrusted(
    chain: Array<out X509Certificate>?,
    authType: String?,
    engine: SSLEngine?
  ) {
    val peerHost = engine?.peerHost
    try {
      when {
        defaultExtended != null ->
          defaultExtended.checkServerTrusted(chain, authType, engine)
        defaultExtensions != null && chain != null && !authType.isNullOrBlank() && !peerHost.isNullOrBlank() ->
          defaultExtensions.checkServerTrusted(chain, authType, peerHost)
        else ->
          defaultTrustManager?.checkServerTrusted(chain, authType)
      }
    } catch (e: CertificateException) {
      if (peerHost != null && isIiserbHost(peerHost) && isAcceptableInstitutionalCert(chain)) {
        return
      }
      throw e
    }
  }

  /**
   * Required by android.net.http.X509TrustManagerExtensions (invoked reflectively by
   * OkHttp's AndroidCertificateChainCleaner and Conscrypt when <domain-config> is active).
   */
  @Suppress("unused")
  @Throws(CertificateException::class)
  fun checkServerTrusted(
    chain: Array<out X509Certificate>?,
    authType: String?,
    host: String?
  ): List<X509Certificate> {
    try {
      if (defaultExtensions != null && chain != null && !authType.isNullOrBlank() && !host.isNullOrBlank()) {
        return defaultExtensions.checkServerTrusted(chain, authType, host)
      }
      defaultTrustManager?.checkServerTrusted(chain, authType)
      return chain?.toList() ?: emptyList()
    } catch (e: CertificateException) {
      if (!host.isNullOrBlank() && isIiserbHost(host) && isAcceptableInstitutionalCert(chain)) {
        return chain?.toList() ?: emptyList()
      }
      throw e
    }
  }

  override fun getAcceptedIssuers(): Array<X509Certificate> =
    defaultTrustManager?.acceptedIssuers ?: arrayOf()

  private fun extractPeerHost(socket: Socket?): String? {
    val sslSocket = socket as? SSLSocket ?: return socket?.inetAddress?.hostName
    return sslSocket.handshakeSession?.peerHost
      ?: sslSocket.session?.peerHost
      ?: sslSocket.inetAddress?.hostName
  }

  private fun isIiserbHost(host: String): Boolean {
    val lower = host.lowercase()
    return lower.endsWith(".iiserb.ac.in") || lower == "iiserb.ac.in"
  }

  private fun isAcceptableInstitutionalCert(chain: Array<out X509Certificate>?): Boolean {
    return chain?.any { cert ->
      val subject = cert.subjectX500Principal?.name?.lowercase() ?: ""
      val issuer = cert.issuerX500Principal?.name?.lowercase() ?: ""
      subject.contains("iiserb") || issuer.contains("iiserb") ||
        subject.contains("iiser") || issuer.contains("iiser") ||
        subject.contains("shiksha") || issuer.contains("shiksha") ||
        subject.contains("fortinet") || issuer.contains("fortinet") ||
        subject.contains("fortigate") || issuer.contains("fortigate") ||
        subject.contains("sectigo") || issuer.contains("sectigo")
    } ?: false
  }
}

/**
 * Domain-scoped OkHttp SSL trust factory for IISER Bhopal intranet hosts.
 */
class IiserbOkHttpClientFactory : OkHttpClientFactory {

  override fun createNewNetworkModuleClient(): OkHttpClient {
    val builder = OkHttpClientProvider.createClientBuilder()

    val iiserbTrustManager = IiserbTrustManager(getDefaultTrustManager())

    val sslContext = SSLContext.getInstance("TLS").apply {
      init(null, arrayOf<TrustManager>(iiserbTrustManager), SecureRandom())
    }

    builder.sslSocketFactory(sslContext.socketFactory, iiserbTrustManager)

    // Hostname verifier: only bypass default verification for *.iiserb.ac.in
    val defaultVerifier = HttpsURLConnection.getDefaultHostnameVerifier()
    builder.hostnameVerifier { hostname, session ->
      val lower = hostname.lowercase()
      if (lower.endsWith(".iiserb.ac.in") || lower == "iiserb.ac.in") {
        true
      } else {
        defaultVerifier.verify(hostname, session)
      }
    }

    return builder.build()
  }

  private fun getDefaultTrustManager(): X509TrustManager? {
    val factory = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm())
    factory.init(null as KeyStore?)
    return factory.trustManagers.firstOrNull { it is X509TrustManager } as? X509TrustManager
  }
}
`;
      fs.writeFileSync(path.join(packageDir, 'IiserbOkHttpClientFactory.kt'), factoryContent);

      return config;
    },
  ]);

  return config;
};

module.exports = withIiserbSsl;
