import AuthenticationServices
import ExpoModulesCore

/// Passkey HUB ID: ключ на mafhub.pro (webcredentials:mafhub.pro в приложении), один на MafHUB,
/// My HUB и MafBoard. На входе — JSON-опции сервера (simplewebauthn), на выходе — ответ WebAuthn JSON,
/// как у браузера: сервер проверяет его тем же кодом.
public final class HubPasskeyModule: Module {
  public func definition() -> ModuleDefinition {
    Name("HubPasskey")

    Function("isSupported") { () -> Bool in
      if #available(iOS 16.0, *) { return true }
      return false
    }

    AsyncFunction("create") { (optionsJSON: String, promise: Promise) in
      Task { @MainActor in
        do {
          promise.resolve(try await PasskeyFlow.create(optionsJSON))
        } catch {
          PasskeyFlow.reject(promise, error)
        }
      }
    }

    AsyncFunction("get") { (optionsJSON: String, promise: Promise) in
      Task { @MainActor in
        do {
          promise.resolve(try await PasskeyFlow.get(optionsJSON))
        } catch {
          PasskeyFlow.reject(promise, error)
        }
      }
    }
  }
}

private enum PasskeyError: Error {
  case cancelled, badOptions, failed
}

@MainActor
private enum PasskeyFlow {
  static func create(_ json: String) async throws -> String {
    guard
      let options = object(json),
      let challenge = data(options["challenge"]),
      let rp = options["rp"] as? [String: Any], let rpId = rp["id"] as? String,
      let user = options["user"] as? [String: Any], let userId = data(user["id"]), let userName = user["name"] as? String
    else { throw PasskeyError.badOptions }
    let provider = ASAuthorizationPlatformPublicKeyCredentialProvider(relyingPartyIdentifier: rpId)
    let request = provider.createCredentialRegistrationRequest(challenge: challenge, name: userName, userID: userId)
    let excluded = (options["excludeCredentials"] as? [[String: Any]] ?? []).compactMap { data($0["id"]) }
    if #available(iOS 17.4, *) {
      request.excludedCredentials = excluded.map { ASAuthorizationPlatformPublicKeyCredentialDescriptor(credentialID: $0) }
    }
    let authorization = try await perform(request)
    guard
      let credential = authorization.credential as? ASAuthorizationPlatformPublicKeyCredentialRegistration,
      let attestation = credential.rawAttestationObject
    else { throw PasskeyError.failed }
    let id = credential.credentialID.base64URL
    return try string([
      "id": id, "rawId": id, "type": "public-key", "authenticatorAttachment": "platform", "clientExtensionResults": [String: Any](),
      "response": [
        "clientDataJSON": credential.rawClientDataJSON.base64URL,
        "attestationObject": attestation.base64URL,
        "transports": ["internal", "hybrid"],
      ],
    ])
  }

  static func get(_ json: String) async throws -> String {
    guard let options = object(json), let challenge = data(options["challenge"]) else { throw PasskeyError.badOptions }
    let rpId = options["rpId"] as? String ?? "mafhub.pro"
    let provider = ASAuthorizationPlatformPublicKeyCredentialProvider(relyingPartyIdentifier: rpId)
    let request = provider.createCredentialAssertionRequest(challenge: challenge)
    let allowed = (options["allowCredentials"] as? [[String: Any]] ?? []).compactMap { data($0["id"]) }
    request.allowedCredentials = allowed.map { ASAuthorizationPlatformPublicKeyCredentialDescriptor(credentialID: $0) }
    let authorization = try await perform(request)
    guard let credential = authorization.credential as? ASAuthorizationPlatformPublicKeyCredentialAssertion else { throw PasskeyError.failed }
    let id = credential.credentialID.base64URL
    var response: [String: Any] = [
      "clientDataJSON": credential.rawClientDataJSON.base64URL,
      "authenticatorData": credential.rawAuthenticatorData.base64URL,
      "signature": credential.signature.base64URL,
    ]
    if let userId = credential.userID { response["userHandle"] = userId.base64URL }
    return try string([
      "id": id, "rawId": id, "type": "public-key", "authenticatorAttachment": "platform", "clientExtensionResults": [String: Any](),
      "response": response,
    ])
  }

  static func reject(_ promise: Promise, _ error: Error) {
    switch error as? PasskeyError {
    case .cancelled?: promise.reject("ERR_PASSKEY_CANCELLED", "Отменено")
    case .badOptions?: promise.reject("ERR_PASSKEY_OPTIONS", "Сервер прислал непонятные параметры ключа")
    default: promise.reject("ERR_PASSKEY_FAILED", "Ключ не сработал на этом устройстве")
    }
  }

  private static func perform(_ request: ASAuthorizationRequest) async throws -> ASAuthorization {
    let delegate = Delegate()
    let controller = ASAuthorizationController(authorizationRequests: [request])
    controller.delegate = delegate
    controller.presentationContextProvider = delegate
    return try await withCheckedThrowingContinuation { continuation in
      delegate.continuation = continuation
      controller.performRequests()
    }
  }

  private static func object(_ json: String) -> [String: Any]? {
    guard let raw = json.data(using: .utf8) else { return nil }
    return (try? JSONSerialization.jsonObject(with: raw)) as? [String: Any]
  }

  private static func data(_ value: Any?) -> Data? {
    (value as? String).flatMap(Data.init(base64URL:))
  }

  private static func string(_ object: [String: Any]) throws -> String {
    let raw = try JSONSerialization.data(withJSONObject: object)
    guard let text = String(data: raw, encoding: .utf8) else { throw PasskeyError.failed }
    return text
  }

  private final class Delegate: NSObject, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    var continuation: CheckedContinuation<ASAuthorization, Error>?
    /// Держит себя, пока система не ответит: контроллер хранит делегата слабой ссылкой.
    private var keepAlive: Delegate?

    override init() {
      super.init()
      keepAlive = self
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
      finish(.success(authorization))
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
      let cancelled = (error as? ASAuthorizationError)?.code == .canceled
      finish(.failure(cancelled ? PasskeyError.cancelled : PasskeyError.failed))
    }

    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
      let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
      return scenes.flatMap(\.windows).first(where: \.isKeyWindow) ?? ASPresentationAnchor()
    }

    private func finish(_ result: Result<ASAuthorization, Error>) {
      continuation?.resume(with: result)
      continuation = nil
      keepAlive = nil
    }
  }
}

private extension Data {
  init?(base64URL text: String) {
    var base64 = text.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
    base64 += String(repeating: "=", count: (4 - base64.count % 4) % 4)
    self.init(base64Encoded: base64)
  }

  var base64URL: String {
    base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
  }
}
