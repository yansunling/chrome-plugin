### 自动填充密码器
### 输入历史

- 网页中的文本、搜索、邮箱、电话、网址、数字、密码输入框及多行文本框，输入时立即保存，停顿 1 秒、失焦或提交时结束本轮记录。同一轮只保留最新输入。
- 双击输入框查看历史，点击某一条回填；点击该条右侧“删除”仅删除这一条，删除后列表保持展开；按 Esc 或点击外部关闭，点击“清空历史”删除当前字段全部记录。
- 普通输入框聚焦时显示已有历史，输入后按前缀筛选。密码框、标记为敏感的字段和已有联想控件的输入框不会自动展开。
- 粘贴内容也会记录，以粘贴后输入框的实际内容为准；历史按完整原文去重，重复内容只保留一条并排到最前。
- 按网站、页面和字段区分，支持动态表单及匹配网址的 iframe；每个字段保留最近 10 条去重记录，总计保留最近使用的 100 个字段，单条最多 1000 字符，空白和超长内容不记录。
- 包含密码、验证码等敏感内容，明文保存在本机 `chrome.storage.local`，历史列表也明文展示，不上传服务器。
- 更新后在 `chrome://extensions/` 重新加载插件，再刷新需要使用的网页。仅从更新后开始记录，不会恢复此前未记录的输入。

### 这是一款登录页面，自动填充密码chrome浏览器插件

#### 直接下载，可使用，By Heavy

#### 实现逻辑：
1 进入或刷新登录页面，可以是任何网站

2 插件自动调取接口API获取到用户名和密码(见background.js)

3 插件自动识别出页面中type="password"的输入框作和它的前一个type="text"的输入框，分别作为目标输入框

4 插件自动向目标输入框中填充用户名和密码


#### 要点：
1 插件开发技术

2 background和content消息通信技术

3 识别html元素技术


#### chrome浏览器插件开发实现，可见manifest.js 详细文档可网上查阅


### 使用方法：
1 chrome浏览器输入：chrome://extensions/ 打开界面，也可重设置中进入：设置=》更多工具=》拓展程序

2 打开开发者模式，如图：
![image](https://user-images.githubusercontent.com/14215192/123385623-4f90d780-d5c8-11eb-8714-4ff39dae9072.png)

3 加载对应文件目录即可，如图：
![image](https://user-images.githubusercontent.com/14215192/123385687-659e9800-d5c8-11eb-9c90-7fcf5e9c0eec.png)

![image](https://user-images.githubusercontent.com/14215192/123385772-80710c80-d5c8-11eb-8379-03743704efba.png)

4 安装成功视图：
![image](https://user-images.githubusercontent.com/14215192/123385935-b1e9d800-d5c8-11eb-9e8e-681d351cee2e.png)

![image](https://user-images.githubusercontent.com/14215192/123385978-bdd59a00-d5c8-11eb-931a-25ce775576db.png)


### 演示效果：

![image](https://user-images.githubusercontent.com/14215192/123385194-df825180-d5c7-11eb-8ae0-072e98a7f8b3.png)

![image](https://user-images.githubusercontent.com/14215192/123385230-e8732300-d5c7-11eb-8997-2a7c7b683d25.png)

![image](https://user-images.githubusercontent.com/14215192/123385259-ee690400-d5c7-11eb-9e6d-035a29daad4f.png)

