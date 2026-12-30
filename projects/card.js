/* Project walkthrough: prepaid card app (Android, Kotlin).
   Same rules as portal.js: public page, flows only, no domains, ids or keys. */
const PRJ_CARD={
 id:'card',name:'Vpreca Plus',
 title:'Vpreca Plus (Android)',
 stack:['Kotlin','Single Activity + Navigation','MVVM + LiveData','Hilt','Coroutines','Retrofit / OkHttp','Paging 3','Cognito (gọi trực tiếp)','Android Keystore + Biometric','CameraX','OCR (Textract, Google Vision)','eKYC SDK','Firebase (FCM, Remote Config, Crashlytics)','AppsFlyer'],
 lede:'App Android quản lý thẻ trả trước ở Nhật: xem số dư và lịch sử, nạp tiền bằng thẻ, ngân hàng, mã code hoặc thẻ quà tặng, trả sau, khóa và cấp lại thẻ, xác minh danh tính (eKYC). Backend là REST API của khách hàng, code backend không nằm trong repo này.',
 pitch:{
  vi:'Vpreca Plus là app Android quản lý thẻ trả trước cho một công ty tài chính ở Nhật, viết bằng Kotlin theo MVVM, một Activity với Navigation Component, Hilt và Coroutines. App gọi REST API của khách hàng bằng Retrofit và dùng Cognito để cấp token. Phần mình thấy đáng nói là bảo mật. Đăng nhập có hai lớp gồm mật khẩu và mã SMS, request quan trọng có chữ ký HMAC, token được mã hóa bằng Android Keystore và mở bằng sinh trắc học, có SSL pinning và chặn máy root. Mình cũng làm việc với OCR đọc mã thẻ quà tặng, SDK eKYC, push notification và ép cập nhật phiên bản bằng Remote Config.',
  en:'Vpreca Plus is an Android app for managing prepaid cards, built for a finance company in Japan. It is written in Kotlin with MVVM, a single activity with the Navigation Component, Hilt and Coroutines. It calls the client\'s REST API through Retrofit and uses Cognito for tokens. The part I would highlight is security. Sign-in has two steps, a password and an SMS code. Sensitive requests carry an HMAC signature. Tokens are encrypted with the Android Keystore and unlocked with biometrics. There is SSL pinning and a root check. I also worked with OCR for gift codes, an eKYC SDK, push notifications and forced updates through Remote Config.'},
 arch:`Fragment (ViewBinding) <--LiveData-- ViewModel (@HiltViewModel)
                                       |  suspend
                                       v
                                  Repository  -->  Result.Success / Result.Error
                                       |
        +------------------------------+------------------------------+
        v                              v                              v
   ApiService (Retrofit)        CognitoService (Retrofit)     Dịch vụ khác (Retrofit / SDK)
   AppRequestInterceptor        InitiateAuth, SignUp          Textract, Vision, mã bưu điện,
   (token, id thiết bị,                                       eKYC, FCM, Remote Config
    refresh token, map lỗi)
        |
        v
   REST API của khách hàng

SecureStore: token mã hóa bằng khóa trong Android Keystore (thường hoặc sinh trắc học)`,
 funcs:[
 {g:'Nền tảng và cấu hình',t:'Môi trường, khóa bí mật và Hilt',
  s:'Product flavor tách Dev và Prod. Hilt tạo các dịch vụ dùng chung một lần cho cả app.',
  flow:[
   ['Gradle','Hai flavor <code>Dev</code> và <code>Prod</code> đặt host API, cấu hình Cognito vào <code>BuildConfig</code>.'],
   ['Gradle','Giá trị nhạy cảm và thông tin ký app đọc từ file <code>.properties</code> riêng, không ghi trong <code>build.gradle</code>.'],
   ['Hilt','<code>di/AppModule.kt</code> cung cấp Retrofit, OkHttp, các Service, Repository, UserManager, SecureStore dạng <code>@Singleton</code>.'],
   ['Hilt','Activity và Fragment gắn <code>@AndroidEntryPoint</code>, ViewModel gắn <code>@HiltViewModel</code> và nhận phụ thuộc qua constructor.'],
   ['R8','Bản release bật minify, cần rule giữ lại model của Gson và các SDK.']],
  cfg:[['Nhiều host','API sau đăng nhập và API trước đăng nhập (login, đăng ký, OTP) dùng host khác nhau, truyền bằng <code>@Url</code>']],
  code:`@Module
@InstallIn(SingletonComponent::class)
object AppModule {
  @Provides @Singleton
  fun provideApiService(interceptor: AppRequestInterceptor): ApiService =
    Retrofit.Builder()
      .baseUrl(BuildConfig.API_HOST)
      .client(OkHttpClient.Builder().addInterceptor(interceptor).build())
      .addConverterFactory(GsonConverterFactory.create())
      .build()
      .create(ApiService::class.java)
}`,
  files:['app/build.gradle','di/AppModule.kt','data/api/ApiService.kt'],
  say:'Hilt giúp mọi nơi dùng chung một UserManager và một interceptor, và thay được bản giả khi test.'},

 {g:'Tài khoản và đăng nhập',t:'Đăng nhập: API khách hàng, OTP qua SMS, rồi Cognito',
  s:'Ba bước nối nhau bằng một requestId. Token chỉ được cấp ở bước cuối.',
  flow:[
   ['Fragment','LoginViewModel kiểm tra định dạng ID và mật khẩu bằng regex.'],
   ['REST API','POST <code>/members/login</code> kèm header <code>signature</code> (HMAC-SHA256 của nội dung). Đúng thì trả <code>requestId</code>, <code>clientManageId</code> và gửi SMS.'],
   ['Fragment','Sang màn nhập mã SMS 4 số, truyền <code>LoginData</code> bằng Safe Args.'],
   ['REST API','<code>telConfirm(authCode, requestId)</code> xác nhận mã, trả <code>requestId</code> mới.'],
   ['Cognito','App gọi thẳng Cognito qua HTTP: <code>InitiateAuth</code>, flow <code>USER_PASSWORD_AUTH</code>, kèm <code>SECRET_HASH</code> và <code>ClientMetadata.RequestId</code>. Nhận ID token và refresh token.'],
   ['SecureStore','Token được mã hóa rồi lưu.'],
   ['REST API','Lần đầu trên máy này hoặc đổi tài khoản: <code>updateTerminalId</code> gắn tài khoản với thiết bị. Nhờ đó mỗi tài khoản chỉ dùng trên một máy.'],
   ['Fragment','Vào Home, gọi <code>getTopInfo</code> lấy thẻ và số dư.']],
  cfg:[['Không dùng Amplify','Chỉ cần vài API của Cognito nên gọi bằng Retrofit: POST tới <code>cognito-idp.{region}.amazonaws.com</code>, header <code>X-Amz-Target: AWSCognitoIdentityProviderService.InitiateAuth</code>, content type <code>application/x-amz-json-1.1</code>'],['SECRET_HASH','<code>Base64(HMAC_SHA256(client_secret, username + client_id))</code>. Cognito bắt buộc khi app client có secret'],['ClientMetadata','Dữ liệu phụ Cognito chuyển cho Lambda trigger. Ở đây là requestId, để backend có thể nối lần đăng nhập với bước OTP']],
  code:`interface CognitoService {
  @Headers("Content-Type: application/x-amz-json-1.1",
           "X-Amz-Target: AWSCognitoIdentityProviderService.InitiateAuth")
  @POST("/")
  suspend fun signIn(@Body body: AuthRequestBody): CognitoSignInResponse
}

// ViewModel của màn OTP (rút gọn)
val sms = userRepository.telConfirm(TelConfirmRequest(authCode, loginData.requestId))
if (sms is Result.Success) {
  loginData.requestId = sms.data.requestId
  val auth = cognitoAuthManager.cognitoSignIn(ctx, loginId, password, loginData.requestId)
  if (auth is Result.Success && (firstTime || lastLoginId != loginId)) updateTerminalId()
}`,
  files:['ui/login/LoginViewModel.kt','ui/smsverify/SMSVerifyViewModel.kt','data/CognitoAuthManager.kt','data/model/Cognito.kt'],
  say:'So với web dùng Amplify: ở đó là <b>SRP</b>, mật khẩu không gửi đi; ở đây là <code>USER_PASSWORD_AUTH</code>, mật khẩu đi trong TLS. Phần Lambda trigger phía Cognito không có trong repo app, nên khi kể hãy nói “backend kiểm tra” thay vì khẳng định chi tiết.'},

 {g:'Tài khoản và đăng nhập',t:'Đăng ký tài khoản',
  s:'Xác nhận số điện thoại và email bằng OTP, nhập thông tin, rồi tạo tài khoản ở hai nơi: Cognito và hệ thống thành viên.',
  flow:[
   ['REST API','Gửi OTP tới số điện thoại, xác nhận; làm tương tự với email.'],
   ['Fragment','Nhập họ tên, kana, ngày sinh, giới tính, mẫu thẻ, ID và mật khẩu. Dữ liệu gom trong <code>SignupData</code>.'],
   ['Cognito','<code>SignUp</code> với ID, mật khẩu, SecretHash. Trùng ID thì báo <code>UsernameExistsException</code> thành câu thông báo dễ hiểu.'],
   ['SecureStore','Lưu bản mã hóa của thông tin vừa đăng ký, phòng khi bước sau lỗi.'],
   ['REST API','POST <code>/members</code> tạo thành viên, có chữ ký.'],
   ['App','Nếu bước này lỗi, lần thử lại sẽ thấy tài khoản Cognito đã tồn tại trên máy: đăng nhập lại để xác nhận thay vì báo “ID đã tồn tại”, rồi tạo thành viên tiếp.']],
  files:['ui/signup/ConfirmSignupDataViewModel.kt','ui/signup/RegisterPasswordViewModel.kt','security/CognitoSecureStorage.kt'],
  say:'Đây là câu chuyện rất đáng kể: <b>ghi vào hai hệ thống mà không có transaction</b>. App phục hồi bằng cách làm cho lần thử lại chạy tiếp được. Hướng tốt hơn: để backend tạo cả hai, app chỉ gọi một API.'},

 {g:'Tài khoản và đăng nhập',t:'Interceptor: gắn token, làm mới token, đăng xuất bắt buộc',
  s:'Mọi request đi qua một interceptor. ViewModel không cần biết token hết hạn lúc nào.',
  flow:[
   ['Interceptor','Thêm header: ID token, id thiết bị, thời điểm gửi.'],
   ['REST API','Lỗi nghiệp vụ trả bằng <code>resultCode</code> trong body.'],
   ['Interceptor','Token hết hạn: khóa <code>Mutex</code>, gọi Cognito với <code>REFRESH_TOKEN_AUTH</code>, lưu token mới, gửi lại request cũ đúng một lần.'],
   ['Interceptor','Tài khoản đăng nhập ở máy khác hoặc phiên bị hủy: xóa phiên và mở lại <code>MainActivity</code> ở màn đăng nhập.'],
   ['Interceptor','Mất mạng thành <code>NoConnectivityException</code>, lỗi server thành <code>InternalServerException</code>, còn lại là <code>ApiException</code> kèm mã lỗi.'],
   ['ViewModel','Nhận <code>Result.Error</code>, chọn thông báo theo loại lỗi. Bảng mã lỗi nằm ở <code>utils/ApiError.kt</code>.']],
  code:`// Cách viết nên dùng: OkHttp Authenticator, kiểm lại token bên trong lock
class TokenAuthenticator(private val store: TokenStore) : Authenticator {
  private val lock = Any()
  override fun authenticate(route: Route?, response: Response): Request? {
    if (response.priorResponse != null) return null          // đã thử lại rồi
    val used = response.request.header("idToken")
    synchronized(lock) {
      val current = store.idToken()
      val token = if (current != used) current               // request khác đã refresh
                  else store.refreshBlocking() ?: return null
      return response.request.newBuilder().header("idToken", token).build()
    }
  }
}   // Authenticator chỉ chạy với HTTP 401; API trả lỗi trong body thì vẫn cần interceptor`,
  files:['data/api/AppRequestInterceptor.kt','data/CognitoAuthManager.kt','utils/ApiError.kt'],
  say:'Câu hỏi kinh điển: “5 request cùng nhận lỗi hết hạn thì sao?” Trả lời: khóa lại, request đầu refresh, các request sau vào lock thấy token đã đổi thì dùng luôn. Code hiện có lock nhưng chưa kiểm lại token bên trong, đó là điểm bạn sẽ cải tiến.'},

 {g:'Bảo mật',t:'Lưu token và đăng nhập bằng sinh trắc học',
  s:'Khóa nằm trong Android Keystore, token chỉ lưu ở dạng mã hóa. Bật sinh trắc học thì khóa chỉ dùng được sau khi quét vân tay hoặc khuôn mặt.',
  flow:[
   ['Keystore','Tạo khóa AES-GCM. Khóa không bao giờ ra khỏi Keystore.'],
   ['SecureStore','<b>Thường</b>: mã hóa token bằng khóa thường. <b>Sinh trắc học</b>: dùng khóa có <code>setUserAuthenticationRequired(true)</code>.'],
   ['BiometricPrompt','Khi mở app: truyền <code>Cipher</code> trong <code>CryptoObject</code>, yêu cầu mức <code>BIOMETRIC_STRONG</code>.'],
   ['ViewModel','Quét đúng, hệ thống mở khóa cipher. <code>loginWithCipher(cipher)</code> giải mã token rồi vào Home, không cần mật khẩu hay SMS.'],
   ['Keystore','Người dùng thêm vân tay mới thì khóa cũ mất hiệu lực (<code>KeyPermanentlyInvalidatedException</code>). App tạo khóa mới và yêu cầu đăng nhập bằng mật khẩu.']],
  code:`val spec = KeyGenParameterSpec.Builder(ALIAS, PURPOSE_ENCRYPT or PURPOSE_DECRYPT)
  .setBlockModes(BLOCK_MODE_GCM)
  .setEncryptionPaddings(ENCRYPTION_PADDING_NONE)
  .setUserAuthenticationRequired(true)
  .setInvalidatedByBiometricEnrollment(true)   // mặc định đã là true
  .build()

biometricPrompt.authenticate(promptInfo, BiometricPrompt.CryptoObject(cipher))
// onAuthenticationSucceeded: result.cryptoObject?.cipher -> giải mã token`,
  files:['data/source/SecureStore.kt','biometric/BioManager.kt','ui/login/LoginFragment.kt'],
  say:'Điểm mấu chốt: có <code>CryptoObject</code> thì kết quả quét gắn với việc giải mã thật. Nếu chỉ kiểm callback thành công rồi cho qua, máy bị can thiệp có thể bỏ qua bước này.'},

 {g:'Bảo mật',t:'Chữ ký request, SSL pinning, chặn root, chặn chụp màn hình',
  s:'Các lớp bảo vệ thường gặp ở app tài chính. Bạn nên nói được mỗi lớp chống cái gì.',
  flow:[
   ['App','<b>Chữ ký</b>: ghép các field theo thứ tự cố định, tính HMAC-SHA256, gửi ở header <code>signature</code>. Server tính lại; lệch là dữ liệu đã bị sửa.'],
   ['Android','<b>SSL pinning</b>: <code>network_security_config.xml</code> khai hash public key của CA cho từng tên miền. Chứng chỉ lạ thì kết nối bị từ chối, chống đọc lén qua proxy.'],
   ['App','<b>Root</b>: thư viện RootBeer kiểm lúc mở app, bản release thì báo và thoát.'],
   ['Android','<b>FLAG_SECURE</b>: chặn chụp màn hình và che app trong danh sách ứng dụng gần đây.']],
  cfg:[['Pin có hạn','Có thuộc tính <code>expiration</code> và nên khai kèm <b>pin dự phòng</b>. CA đổi khóa mà app chưa có pin mới thì app mất kết nối cho tới khi người dùng cập nhật'],['Pin vào đâu','Pin vào root CA thì ít phải đổi hơn pin vào chứng chỉ của server; đổi lại phạm vi tin cậy rộng hơn']],
  code:`<domain-config cleartextTrafficPermitted="false">
  <domain includeSubdomains="true">api.example.com</domain>
  <pin-set expiration="2027-12-31">
    <pin digest="SHA-256">pin đang dùng (base64)</pin>
    <pin digest="SHA-256">pin dự phòng (base64)</pin>
  </pin-set>
</domain-config>`,
  files:['app/src/main/res/xml/network_security_config.xml','data/SignatureMessage.kt','MainActivity.kt'],
  say:'Hãy nói thẳng: các lớp ở client chỉ <b>làm khó</b> kẻ tấn công. Quyết định cuối cùng, như hạn mức hay quyền, luôn nằm ở server.'},

 {g:'Nghiệp vụ thẻ',t:'Trang chủ, lịch sử giao dịch và cách một màn hình lấy dữ liệu',
  s:'Mẫu chung cho mọi màn hình: Fragment quan sát LiveData, ViewModel gọi Repository, Repository trả về Result.',
  flow:[
   ['Fragment','Gọi <code>viewModel.loadTopInfo()</code>, quan sát <code>topInfoResult</code> và <code>loading</code>.'],
   ['ViewModel','<code>viewModelScope.launch</code>, gọi repository, cập nhật LiveData.'],
   ['Repository','<code>withContext(Dispatchers.IO)</code>, bọc try/catch, trả <code>Result.Success</code> hoặc <code>Result.Error</code>.'],
   ['REST API','GET <code>/members/{id}/top</code>: thẻ, số dư, thông báo. Sau đó lấy trạng thái eKYC.'],
   ['Paging 3','Lịch sử giao dịch dùng <code>PagingSource</code>, tải từng trang khi cuộn.'],
   ['App','Nếu lấy trang chủ lỗi ngay sau khi đăng nhập (hai máy vào cùng lúc), app gắn lại thiết bị bằng <code>updateTerminalId</code> rồi tải lại.']],
  code:`class StatementPagingSource(private val repo: RemoteRepository, private val month: String)
  : PagingSource<Int, Statement>() {
  override suspend fun load(params: LoadParams<Int>): LoadResult<Int, Statement> {
    val page = params.key ?: 1
    return when (val r = repo.getStatements(month, page)) {
      is Result.Success -> LoadResult.Page(r.data.items,
          prevKey = if (page == 1) null else page - 1,
          nextKey = if (r.data.items.isEmpty()) null else page + 1)
      is Result.Error -> LoadResult.Error(r.exception)
    }
  }
  override fun getRefreshKey(state: PagingState<Int, Statement>): Int? = null
}`,
  files:['ui/home/HomeViewModel.kt','data/RemoteRepository.kt','ui/inquiry_statement/InquiryStatementPagingSource.kt'],
  say:'Nếu được hỏi hiện đại hóa: <code>StateFlow</code> và <code>UiState</code> thay cho nhiều LiveData rời, Compose cho màn mới, <code>SharedFlow</code> thay EventBus. <code>getRefreshKey</code> trong code hiện để <code>TODO()</code>, gọi <code>refresh()</code> sẽ crash, nên trả <code>null</code> như trên hoặc tính từ <code>anchorPosition</code>.'},

 {g:'Nghiệp vụ thẻ',t:'Nạp tiền, trả sau, khóa và cấp lại thẻ',
  s:'Các thao tác đổi số dư đều đi theo một khuôn: nhập, xác nhận, ký, gửi, tải lại số dư.',
  flow:[
   ['Fragment','Nhập số tiền và nguồn: thẻ tín dụng, ngân hàng, mã code, thẻ quà tặng hoặc trả sau.'],
   ['Fragment','Màn xác nhận hiện lại toàn bộ. Nút có chống bấm hai lần.'],
   ['REST API','Một số luồng (ngân hàng, trả sau) yêu cầu OTP qua SMS lần nữa.'],
   ['REST API','POST <code>/balances/{id}/charge/bank</code>, <code>/charge/code</code>, <code>/charge/gift</code>… kèm <code>signature</code>.'],
   ['ViewModel','Thành công thì sang màn hoàn tất và tải lại thông tin trang chủ. Lỗi thì hiện thông báo theo mã.'],
   ['REST API','<b>Khóa thẻ, cấp lại</b>: lấy danh sách lý do, chọn, gửi <code>/cards/stop</code> hoặc <code>/cards/request</code>. Điều kiện và phí do server kiểm.']],
  files:['ui/charge_bank/','ui/charge_code/','ui/charge_gift/','ui/deferred/','data/model/*Request.kt (createSignature)'],
  say:'Câu hỏi hay gặp: “timeout khi nạp tiền thì sao?” Không tự gửi lại request tiền. Tải lại số dư hoặc lịch sử để biết kết quả, và đề xuất <b>idempotency key</b> để server nhận ra request trùng.'},

 {g:'Tích hợp bên thứ ba',t:'OCR: chụp thẻ quà tặng để đọc mã',
  s:'Gọi AWS Textract trước. Không đọc được thì chuyển sang Google Vision.',
  flow:[
   ['CameraX','Xin quyền camera, hiện preview, chụp bằng <code>ImageCapture</code>, tự lấy nét vào khung.'],
   ['ViewModel','Xoay ảnh theo EXIF, thu nhỏ còn 1024px, chuyển base64.'],
   ['Textract','Gửi qua API Gateway, server gọi Textract. App không giữ khóa AWS.'],
   ['ViewModel','Làm sạch chữ: bỏ khoảng trắng, sửa ký tự dễ nhầm, lọc bằng regex của mã.'],
   ['Google Vision','Không ra mã hợp lệ thì cắt ảnh theo khung và gọi <code>TEXT_DETECTION</code>. Nếu kết quả có chữ O (dễ nhầm với số 0), cắt sát vùng chữ và đọc lại lần nữa.'],
   ['Fragment','Trả mã về màn trước bằng <code>savedStateHandle</code>; người dùng vẫn sửa được.']],
  cfg:[['Bộ nhớ','<code>recycle()</code> bitmap sau khi dùng và đóng <code>ImageProxy</code>, nếu không camera sẽ đứng']],
  files:['ui/ocr/CameraFragment.kt','ui/ocr/CameraViewModel.kt','data/api/AWSTextractService.kt','data/api/GoogleVisionService.kt'],
  say:'Kể theo hướng xử lý sai số: hai nhà cung cấp, quy tắc sửa ký tự, đọc lại vùng nhỏ, và luôn cho người dùng sửa tay.'},

 {g:'Tích hợp bên thứ ba',t:'eKYC: xác minh danh tính',
  s:'SDK bên thứ ba lo chụp giấy tờ và khuôn mặt. App điều phối các bước và báo kết quả cho backend.',
  flow:[
   ['Fragment','Chọn quốc tịch, nghề nghiệp, tên in trên thẻ.'],
   ['REST API','GET <code>/ekyc/{id}/applyNumber</code> lấy số đơn. Có lưu tạm để vào lại không phải xin số mới.'],
   ['SDK','Đổi số đơn lấy <b>matching id</b>, mã của phiên xác minh.'],
   ['SDK','Chụp giấy tờ: mặt trước, chụp nghiêng (chứng minh là thẻ thật), mặt sau. Mỗi ảnh xem lại rồi đăng ký lên server của SDK.'],
   ['SDK','Chụp khuôn mặt, đăng ký ảnh selfie.'],
   ['SDK','<code>applyVerification</code> gửi yêu cầu đối chiếu, trả <code>applyId</code>. Rỗng thì phải chụp lại.'],
   ['REST API','Gửi số đơn, applyId, nghề nghiệp, quốc tịch cho backend, có chữ ký.'],
   ['REST API','Kết quả không có ngay. Trang chủ gọi <code>/ekyc/{id}/confirm</code> để hiện trạng thái.']],
  cfg:[['Tích hợp SDK','File <code>.aar</code> trong <code>app/libs</code> kèm license; cần rule R8 riêng'],['Dữ liệu nhạy cảm','Ảnh chỉ giữ trong bộ nhớ ở <code>EKYCManager</code>, thu hồi bitmap khi xong hoặc khi đóng app']],
  files:['ui/ekyc/','ui/ekyc/module_ekyc/','data/EKYCManager.kt','data/RemoteRepository.kt'],
  say:'Ghi điểm khi nói về bộ nhớ (nhiều ảnh lớn), xử lý khi người dùng thoát giữa chừng, và chuyện kết quả đến sau.'},

 {g:'Tích hợp bên thứ ba',t:'Push notification, ép cập nhật và đo lường',
  s:'Firebase lo push và cấu hình từ xa. AppsFlyer đo nguồn cài đặt.',
  flow:[
   ['FCM','<code>MyFirebaseMessagingService</code> nhận tin, dựng thông báo có ảnh (BigPicture), gắn <code>click_link</code> vào intent.'],
   ['Android','Android 8 trở lên cần notification channel. Android 13 trở lên phải xin quyền <code>POST_NOTIFICATIONS</code>.'],
   ['MainActivity','Mở từ thông báo thì đọc <code>click_link</code> và mở trang tương ứng.'],
   ['Remote Config','Mở app thì <code>fetchAndActivate</code>, so phiên bản tối thiểu với phiên bản đang chạy. Thấp hơn thì hiện hộp thoại không tắt được, dẫn tới Google Play.'],
   ['Analytics','Mỗi lần đổi màn hình gửi <code>screen_view</code> trong một listener chung của NavController. AppsFlyer ghi mốc hoàn tất đăng nhập.'],
   ['Crashlytics','Thu crash theo phiên bản, cần upload file mapping của R8 để đọc được stack trace.']],
  cfg:[['Hai loại message','App ở nền mà tin là <b>notification message</b> thì hệ thống tự hiện, <code>onMessageReceived</code> không chạy. Muốn tự xử lý mọi lúc thì dùng <b>data message</b>']],
  files:['notification/MyFirebaseMessagingService.kt','firebase/FirebaseRemoteConfigChecker.kt','MainActivity.kt'],
  say:'App này không có tác vụ nền định kỳ (không dùng WorkManager hay AlarmManager). Nếu được hỏi về cron trên mobile: dùng <b>WorkManager</b>, chu kỳ tối thiểu 15 phút, hệ thống có thể dời giờ; việc cần đúng giờ nên để server chạy rồi push.'}
 ],
 qa:[
  ['Vì sao không dùng Amplify hay AWS SDK cho Cognito trên app này?','App chỉ cần SignUp, InitiateAuth và refresh. Gọi HTTP bằng Retrofit có sẵn thì app nhẹ hơn, dùng chung cách xử lý lỗi và SSL pinning. Đổi lại phải tự làm refresh token và không có sẵn SRP.','Why not use Amplify or the AWS SDK for Cognito in this app?','The app needs only SignUp, InitiateAuth and token refresh. Calling them over HTTP with Retrofit keeps the app smaller and reuses our error handling and SSL pinning. The cost is writing the token refresh ourselves and not getting SRP for free.'],
  ['Token được lưu ở đâu, vì sao không để thẳng trong SharedPreferences?','SharedPreferences là file XML, máy root hoặc bản sao lưu có thể đọc. App mã hóa token bằng AES-GCM với khóa trong Android Keystore, chỉ lưu bản mã. Bật sinh trắc học thì khóa còn đòi người dùng xác thực.','Where are tokens stored, and why not plain SharedPreferences?','SharedPreferences is an XML file that a rooted device or a backup can expose. We encrypt tokens with AES-GCM using a key held in the Android Keystore and store only the ciphertext. With biometrics on, the key also requires user authentication.'],
  ['Token hết hạn giữa lúc nhiều request chạy song song thì sao?','Chỉ một request được refresh nhờ lock. Các request khác chờ, vào lock thì so token trên request với token đang lưu, khác nhau nghĩa là đã có token mới nên dùng luôn. Mỗi request chỉ thử lại một lần để tránh lặp vô hạn.','What happens when the token expires while several requests are running?','A lock lets only one request refresh. The others wait, then compare the token they used with the stored one. If it differs, a new token is already there and they use it. Each request retries once, which avoids an endless loop.'],
  ['Pin SSL hết hạn hoặc CA đổi thì xử lý thế nào?','Khai sẵn pin dự phòng, theo dõi ngày hết hạn trong README và lịch, phát hành bản có pin mới trước khi đổi, dùng ép cập nhật cho người dùng bản cũ. Cần thử trước trên môi trường staging.','How do you handle a pin that expires or a CA change?','Ship a backup pin, track expiry dates in the README and a calendar, release a version with the new pin before the switch, and use forced update for old versions. We try it on staging first.'],
  ['Đăng ký ghi vào Cognito xong thì API thành viên lỗi, bạn xử lý ra sao?','App lưu mã hóa thông tin đã đăng ký. Khi thử lại, nó đăng nhập Cognito bằng thông tin cũ để chắc tài khoản là của người này, rồi gọi tiếp API thành viên. Nếu người dùng đổi mật khẩu giữa hai lần thì cập nhật mật khẩu sau. Gọn hơn là để backend lo cả hai bước.','Sign-up succeeded in Cognito but the member API failed. What do you do?','The app keeps the registered data encrypted. On retry it signs in to Cognito with that data to confirm the account belongs to this user, then calls the member API again. If the password changed between attempts, it is updated afterwards. Letting the backend own both steps would be cleaner.'],
  ['Vì sao ép một tài khoản chỉ dùng trên một thiết bị?','Đây là yêu cầu của app tài chính để giảm rủi ro chiếm tài khoản. Server lưu id thiết bị; mỗi request gửi id này ở header. Máy khác đăng nhập và gắn lại thì máy cũ nhận mã lỗi và bị đưa về màn đăng nhập.','Why bind an account to one device?','It is a finance requirement that lowers the risk of account takeover. The server stores the device id and every request sends it in a header. When another phone signs in and re-binds, the old phone gets an error code and goes back to sign-in.'],
  ['Nếu làm lại bạn đổi gì?','Gom trạng thái màn hình vào một <code>UiState</code> với StateFlow, thay EventBus bằng SharedFlow, chia module theo tính năng, viết màn mới bằng Compose và thêm test cho interceptor và luồng refresh.','What would you change if you built it again?','Put screen state in a single UiState with StateFlow, replace EventBus with SharedFlow, split the app into feature modules, write new screens in Compose, and add tests for the interceptor and refresh flow.']
 ]
};
