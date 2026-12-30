package breakpoint;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** 서버를 켜고, 같은 네트워크에서 들어올 주소를 알려 준다. */
public final class Main {

    static final int DEFAULT_PORT = 8787;

    public static void main(String[] args) throws Exception {
        int port = args.length > 0 ? Integer.parseInt(args[0]) : DEFAULT_PORT;
        SessionRegistry registry = new SessionRegistry();
        WebServer server = new WebServer(port, registry);
        try {
            server.bind();
        } catch (java.net.BindException busy) {
            System.err.println("Port " + port + " is already in use. Try: java -jar breakpoint.jar " + (port + 1));
            System.exit(1);
        }
        registry.start();
        System.out.println();
        System.out.println("  breakpoint is running");
        System.out.println();
        System.out.println("  This computer : http://localhost:" + port);
        for (String address : lanAddresses()) {
            System.out.println("  Same network  : http://" + address + ":" + port);
        }
        System.out.println();
        System.out.println("  Stop with Ctrl+C");
        System.out.println();
        server.serve();
    }

    private static List<String> lanAddresses() throws Exception {
        List<String> found = new ArrayList<>();
        for (NetworkInterface nic : Collections.list(NetworkInterface.getNetworkInterfaces())) {
            if (!nic.isUp() || nic.isLoopback()) continue;
            for (InetAddress address : Collections.list(nic.getInetAddresses())) {
                if (address instanceof Inet4Address && !address.isLinkLocalAddress()) {
                    found.add(address.getHostAddress());
                }
            }
        }
        return found;
    }
}
