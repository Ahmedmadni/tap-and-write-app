package com.ahmedmadni.nfcpro;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import android.os.SystemClock;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Local UI smoke only: no NFC operation, network request, billing or account is exercised. */
@RunWith(AndroidJUnit4.class)
public class OfflinePagesTest {
    private static String evaluate(ActivityScenario<MainActivity> scenario, String js) throws Exception {
        CountDownLatch complete = new CountDownLatch(1);
        AtomicReference<String> result = new AtomicReference<>();
        scenario.onActivity(activity -> activity.getBridge().getWebView().evaluateJavascript(js, value -> {
            result.set(value);
            complete.countDown();
        }));
        assertTrue("WebView JavaScript callback", complete.await(10, TimeUnit.SECONDS));
        return result.get();
    }

    private static void expectPage(ActivityScenario<MainActivity> scenario, String path, String title) throws Exception {
        long deadline = SystemClock.elapsedRealtime() + 30_000;
        String js = "Boolean(location.pathname.replace(/\\/$/, '') === '" +
                (path.equals("/") ? "" : path) +
                "' && document.querySelector('h1')?.textContent.trim() === '" + title + "')";
        do {
            if ("true".equals(evaluate(scenario, js))) return;
            SystemClock.sleep(250);
        } while (SystemClock.elapsedRealtime() < deadline);
        assertEquals("Expected page " + path + " with title " + title, "true", evaluate(scenario, js));
    }

    private static void expectJs(ActivityScenario<MainActivity> scenario, String expression, String reason) throws Exception {
        long deadline = SystemClock.elapsedRealtime() + 30_000;
        do {
            if ("true".equals(evaluate(scenario, expression))) return;
            SystemClock.sleep(250);
        } while (SystemClock.elapsedRealtime() < deadline);
        assertEquals(reason, "true", evaluate(scenario, expression));
    }

    private static void click(ActivityScenario<MainActivity> scenario, String path) throws Exception {
        assertEquals("Visible local navigation to " + path, "true",
                evaluate(scenario, "(() => { const link = document.querySelector('a[href=\"" + path +
                        "\"]'); if (!link) return false; link.click(); return true; })()"));
    }

    @Test
    public void opensLocalPagesFromFreshLaunch() throws Exception {
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            expectPage(scenario, "/", "NFC Tools");
            click(scenario, "/read");
            expectPage(scenario, "/read", "قراءة بطاقة");
            expectJs(scenario, "Boolean(document.querySelector(\'[data-nfc-platform=\\\"native\\\"]\'))", "Packaged native NFC plugin responds to the supported-device probe");
            click(scenario, "/");
            expectPage(scenario, "/", "NFC Tools");
            click(scenario, "/write");
            expectPage(scenario, "/write", "كتابة بطاقة");
            click(scenario, "/");
            expectPage(scenario, "/", "NFC Tools");
            click(scenario, "/history");
            expectPage(scenario, "/history", "السجل");
            click(scenario, "/");
            expectPage(scenario, "/", "NFC Tools");
            click(scenario, "/lock");
            expectPage(scenario, "/lock", "قفل البطاقة");
            expectJs(scenario, "Boolean(document.querySelector(\'[data-nfc-lock-action]:disabled\') && document.body.innerText.includes(\'غير مدعوم في تطبيق NFC الأصلي\'))", "Unsupported native lock action must remain disabled and clearly explained");
        }
        // Launch a second Activity after the first has closed. Offline CI checks both launches.
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            expectPage(scenario, "/", "NFC Tools");
        }
    }
}
