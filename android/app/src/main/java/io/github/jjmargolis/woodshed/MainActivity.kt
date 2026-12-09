package io.github.jjmargolis.woodshed

import android.os.Bundle
import androidx.activity.enableEdgeToEdge
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(WoodshedPlugin::class.java) // must precede super.onCreate, which builds the bridge
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
    }
}
