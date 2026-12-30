/* Shared tab of the project walkthrough: how to tell a flow, sign-in compared across projects, AWS cheat sheet. */
const PRJ_COMMON={
 id:'common',name:'Ôn nhanh',
 html:`
  <div class="box">
    <h3>Khung kể một function trong 60 giây</h3>
    <ol class="nums">
      <li><b>Mục đích:</b> ai dùng, để làm gì. Một câu.</li>
      <li><b>Đường đi của dữ liệu:</b> FE gọi gì → dịch vụ nào nhận → ghi vào đâu → trả gì về.</li>
      <li><b>Kết nối và cấu hình:</b> xác thực bằng gì (JWT, IAM, API key), config và secret nằm ở đâu.</li>
      <li><b>Khi lỗi:</b> thử lại, chống trùng, thông báo cho người dùng.</li>
      <li><b>Một điều sẽ làm khác.</b> Nói trước điểm yếu tốt hơn để bị hỏi ra.</li>
    </ol>
    <p class="note muted">Ở mỗi dự án: đọc phần giới thiệu thành tiếng, rồi tự kể từng function trước khi mở ra kiểm tra.</p>
  </div>

  <div style="display:grid;gap:10px">
    <h3>Cùng là đăng nhập, ba dự án làm khác nhau</h3>
    <div class="tbl"><table>
      <thead><tr><th>Điểm so sánh</th><th>Grands Portal</th><th>Cloudbox Lesson</th><th>Vpreca Plus</th></tr></thead>
      <tbody>
        <tr><td>Cách nối Cognito</td><td>Amplify JS</td><td>Amplify JS</td><td>HTTP trực tiếp bằng Retrofit</td></tr>
        <tr><td>Kiểu xác thực</td><td>SRP</td><td>SRP</td><td><code>USER_PASSWORD_AUTH</code>, sau khi qua API khách hàng và OTP SMS</td></tr>
        <tr><td>Ai tạo tài khoản</td><td>Hệ thống, khi Salesforce báo có hợp đồng</td><td>Học viên tự đăng ký, xác nhận bằng mã email</td><td>Người dùng tự đăng ký, OTP điện thoại và email</td></tr>
        <tr><td>Hồ sơ người dùng</td><td>Bảng User trong DynamoDB, id = username Cognito</td><td>Bảng Student trong DynamoDB, id = sub, tạo ở trigger PostConfirmation</td><td>Backend của khách hàng, qua REST</td></tr>
        <tr><td>Lưu token</td><td>localStorage (Amplify quản lý)</td><td>localStorage (Amplify quản lý)</td><td>Mã hóa bằng Android Keystore</td></tr>
        <tr><td>Làm mới token</td><td>Amplify tự làm</td><td>Amplify tự làm</td><td>Interceptor tự gọi <code>REFRESH_TOKEN_AUTH</code></td></tr>
        <tr><td>Phân quyền</td><td>Nhóm Cognito + <code>@auth</code></td><td>Nhóm Cognito + <code>@auth</code> + role ở AuthGuard</td><td>Server quyết định, kèm id thiết bị</td></tr>
      </tbody></table></div>
  </div>

  <div style="display:grid;gap:10px">
    <h3>Các dịch vụ đã dùng và câu một dòng cần nhớ</h3>
    <div class="tbl"><table>
      <thead><tr><th>Dịch vụ</th><th>Để làm gì</th><th>Dùng ở đâu</th></tr></thead>
      <tbody>
        <tr><td>Cognito User Pool</td><td>Danh bạ người dùng: đăng nhập, cấp JWT, nhóm, trigger Lambda</td><td>Cả ba</td></tr>
        <tr><td>Cognito Identity Pool</td><td>Đổi JWT (hoặc khách) lấy quyền AWS tạm thời để gọi S3, API Gateway</td><td>Hai web</td></tr>
        <tr><td>AppSync</td><td>GraphQL có sẵn quyền và realtime; resolver đi thẳng DynamoDB hoặc qua Lambda</td><td>Hai web</td></tr>
        <tr><td>API Gateway</td><td>Cửa HTTP cho Lambda: webhook, cookie, API kiểu REST</td><td>Cloudbox Lesson, OCR của Vpreca Plus</td></tr>
        <tr><td>DynamoDB</td><td>NoSQL theo khóa. Truy vấn khác khóa chính thì cần GSI; tránh scan</td><td>Hai web</td></tr>
        <tr><td>Lambda</td><td>Chạy code theo sự kiện, tối đa 15 phút, không giữ trạng thái</td><td>Hai web</td></tr>
        <tr><td>EventBridge</td><td>Hẹn giờ gọi Lambda; cron theo UTC</td><td>Grands Portal</td></tr>
        <tr><td>SQS</td><td>Hàng đợi: tách việc lâu, thử lại từng message, DLQ cho message hỏng</td><td>Grands Portal</td></tr>
        <tr><td>S3 + CloudFront</td><td>Lưu file và phát qua CDN; signed URL / cookie cho file riêng tư</td><td>Hai web</td></tr>
        <tr><td>SSM Parameter Store</td><td>Cất secret, tách theo môi trường, cấp quyền theo role</td><td>Hai web</td></tr>
        <tr><td>MediaConvert</td><td>Chuyển mã video, xuất HLS nhiều mức chất lượng</td><td>Cloudbox Lesson</td></tr>
        <tr><td>OpenSearch</td><td>Tìm kiếm chuỗi, lọc, sắp xếp; đồng bộ từ DynamoDB Stream</td><td>Cloudbox Lesson</td></tr>
      </tbody></table></div>
  </div>

  <div style="display:grid;gap:10px">
    <h3>Tích hợp bên thứ ba: ba kiểu cần phân biệt</h3>
    <div class="tbl"><table>
      <thead><tr><th>Kiểu</th><th>Ví dụ</th><th>Điều phải lo</th></tr></thead>
      <tbody>
        <tr><td>Mình gọi, chờ kết quả ngay</td><td>Tra cứu Salesforce, tạo meeting Zoom, OCR</td><td>Timeout, lấy token OAuth, thử lại có giới hạn, giới hạn tần suất</td></tr>
        <tr><td>Họ gọi mình (webhook)</td><td>Stripe báo đã trả tiền</td><td>Kiểm chữ ký, chống trùng, trả 200 nhanh</td></tr>
        <tr><td>Chạy theo lô, theo giờ</td><td>Đẩy dữ liệu đêm sang Salesforce</td><td>Chạy lại an toàn (upsert), thứ tự dữ liệu, theo dõi dòng lỗi, cảnh báo</td></tr>
      </tbody></table></div>
  </div>`
};
